import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { getLocale, getT } from "@/lib/i18n/server";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { ArchiveVendorButton, DispatchButton, MarkAllButton, PurchaseForm, ReceivePanel, VendorForm } from "@/components/purchasing/Purchasing";
import { restockList, type PurchaseStatus } from "@/lib/purchasing/purchases";
import { shipState } from "@/lib/purchasing/shipping";

// Compras y envíos para tiendas con inventario propio (sin CJ): qué falta enviar, qué reponer, qué
// viene en camino y a quién se le compra. No paga, no escribe a proveedores y no cambia Shopify.
const card = "rounded-2xl border border-neutral-200 bg-white";
const cardTitle = "text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500";
const SHIP_WINDOW_DAYS = 60;
const STATUS_TONE: Record<PurchaseStatus, string> = {
  ordered: "bg-amber-50 text-amber-800",
  partial: "bg-sky-50 text-sky-700",
  received: "bg-emerald-50 text-emerald-700",
  cancelled: "bg-neutral-100 text-neutral-600",
};

export default async function PurchasingPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const { store: requestedStoreId } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const grants = await loadStoreAccessGrants(user.id);
  if (grants.length === 0) redirect("/dashboard");
  const storeId =
    requestedStoreId && grants.some((g) => g.storeId === requestedStoreId) ? requestedStoreId : grants[0].storeId;
  const t = await getT();
  if (!hasCapability(grants, storeId, CAPABILITIES.ordersRead)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
        {t("common.noAccessStore")}
      </div>
    );
  }
  const canManage = hasCapability(grants, storeId, CAPABILITIES.productsManage);
  const canShip = hasCapability(grants, storeId, CAPABILITIES.storeSync);

  const now = new Date().getTime();
  const d30 = new Date(now - 30 * 86_400_000);
  const shipSince = new Date(now - SHIP_WINDOW_DAYS * 86_400_000);
  const [vendors, purchases, openItems, lastByVariant, variants, sold, orders] = await Promise.all([
    prisma.vendor.findMany({ where: { storeId, archivedAt: null }, orderBy: { name: "asc" } }),
    prisma.purchaseOrder.findMany({
      where: { storeId },
      orderBy: { number: "desc" },
      take: 50,
      include: { vendor: { select: { name: true } }, items: { orderBy: { title: "asc" } } },
    }),
    // Aparte de la lista: una compra abierta vieja también cuenta como "en camino".
    prisma.purchaseOrderItem.findMany({
      where: { storeId, purchaseOrder: { status: { in: ["ordered", "partial"] } } },
      select: { variantId: true, quantity: true, received: true, unitCost: true },
    }),
    prisma.purchaseOrderItem.findMany({
      where: { storeId, variantId: { not: null }, purchaseOrder: { status: { not: "cancelled" } } },
      orderBy: { purchaseOrder: { number: "desc" } },
      distinct: ["variantId"],
      select: { variantId: true, purchaseOrder: { select: { vendor: { select: { leadTimeDays: true } } } } },
    }),
    prisma.productVariant.findMany({
      where: { storeId, product: { NOT: { status: "ARCHIVED" } } },
      take: 2000,
      orderBy: [{ product: { title: "asc" } }, { id: "asc" }],
      select: { id: true, title: true, cost: true, product: { select: { title: true, status: true } }, inventoryLevels: { select: { available: true } } },
    }),
    prisma.orderLineItem.groupBy({
      by: ["variantId"],
      where: { storeId, variantId: { not: null }, order: { placedAt: { gte: d30 } } },
      _sum: { quantity: true },
    }),
    prisma.order.findMany({
      where: { storeId, placedAt: { gte: shipSince } },
      orderBy: { placedAt: "asc" },
      take: 500,
      select: {
        id: true,
        name: true,
        placedAt: true,
        currency: true,
        financialStatus: true,
        raw: true,
        customer: { select: { name: true } },
        dispatch: { select: { id: true } },
        supplierOrders: { take: 1, select: { status: true } },
        lineItems: { select: { id: true, quantity: true, variant: { select: { title: true, product: { select: { title: true } } } } } },
      },
    }),
  ]);

  const nameOf = (v: { title: string | null; product: { title: string } }) => (v.title && v.title !== "Default Title" ? `${v.product.title} · ${v.title}` : v.product.title);
  const soldBy = new Map(sold.map((s) => [s.variantId, s._sum.quantity ?? 0]));
  const incoming = new Map<string, number>();
  for (const i of openItems) if (i.variantId) incoming.set(i.variantId, (incoming.get(i.variantId) ?? 0) + i.quantity - i.received);
  const leads = new Map(lastByVariant.map((i) => [i.variantId, i.purchaseOrder.vendor.leadTimeDays]));
  const restock = restockList(
    variants
      .filter((v) => (v.product.status ?? "").toUpperCase() === "ACTIVE")
      .map((v) => ({
        variantId: v.id,
        title: nameOf(v),
        stock: v.inventoryLevels.length ? v.inventoryLevels.reduce((s, l) => s + l.available, 0) : null,
        units30: soldBy.get(v.id) ?? 0,
        incoming: incoming.get(v.id) ?? 0,
        cost: v.cost?.toNumber() ?? null,
        leadTimeDays: leads.get(v.id) ?? null,
      })),
  );

  const states = orders.map((o) => ({ o, state: shipState({ raw: o.raw, financialStatus: o.financialStatus, dispatched: !!o.dispatch, supplierStatus: o.supplierOrders[0]?.status }) }));
  const toShip = states.filter((s) => s.state === "pending" || s.state === "partial");
  const unknown = states.filter((s) => s.state === "unknown");

  const locale = (await getLocale()) === "en" ? "en-US" : "es-DO";
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: orders.at(-1)?.currency ?? "USD" });
  const day = new Intl.DateTimeFormat(locale, { timeZone: "America/Santo_Domingo", day: "numeric", month: "short" });
  // expectedAt es una fecha sin hora, guardada a medianoche UTC.
  const dateOnly = new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "short" });
  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" }).format(new Date(now));

  const kpis = [
    { label: t("buy.kpi.toShip"), value: String(toShip.length) },
    { label: t("buy.kpi.restock"), value: String(restock.length) },
    { label: t("buy.kpi.incoming"), value: String(openItems.reduce((s, i) => s + i.quantity - i.received, 0)) },
    { label: t("buy.kpi.value"), value: money.format(openItems.reduce((s, i) => s + (i.quantity - i.received) * i.unitCost.toNumber(), 0)) },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={t("sup.eyebrow")} title={t("nav.purchasing")} subtitle={t("buy.subtitle")} />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className={`${card} p-4`}>
            <p className="font-mono text-2xl font-semibold text-neutral-900">{k.value}</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.12em] text-neutral-500">{k.label}</p>
          </div>
        ))}
      </section>

      <section className={card}>
        <header className="border-b border-neutral-100 px-5 py-3">
          <p className={cardTitle}>{t("buy.shipTitle")}</p>
          <p className="mt-1 text-xs text-neutral-500">{t("buy.shipNote", { count: SHIP_WINDOW_DAYS })}</p>
        </header>
        {toShip.length === 0 && unknown.length === 0 ? (
          <EmptyState title={t("buy.shipClean")}>{t("buy.shipCleanBody")}</EmptyState>
        ) : (
          <>
            <ul className="divide-y divide-neutral-100">
              {toShip.slice(0, 50).map(({ o, state }) => (
                <li key={o.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-neutral-900">
                      {o.name} <span className="text-xs font-normal text-neutral-500">{day.format(o.placedAt)}{o.customer?.name ? ` · ${o.customer.name}` : ""}</span>
                    </p>
                    <p className="text-xs text-neutral-600">{o.lineItems.map((l) => `${l.quantity} × ${l.variant ? nameOf(l.variant) : t("buy.deletedItem")}`).join(" · ")}</p>
                  </div>
                  {state === "partial" && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] text-sky-700">{t("buy.ship.partial")}</span>}
                  {canShip && <DispatchButton storeId={storeId} orderId={o.id} />}
                </li>
              ))}
            </ul>
            {toShip.length > 50 && <p className="px-5 py-2 text-xs text-neutral-500">{t("buy.more", { count: toShip.length - 50 })}</p>}
            {unknown.length > 0 && (
              <details className="border-t border-neutral-100 px-5 py-3">
                <summary className="cursor-pointer text-sm text-amber-800">{t("buy.unknownTitle", { count: unknown.length })}</summary>
                <p className="mt-2 text-xs text-neutral-600">{t("buy.unknownBody")}</p>
                <p className="mt-2 text-xs text-neutral-800">{unknown.map((u) => u.o.name).join(", ")}</p>
                {canShip && <MarkAllButton storeId={storeId} orderIds={unknown.slice(0, 200).map((u) => u.o.id)} />}
              </details>
            )}
          </>
        )}
      </section>

      <section className={card}>
        <header className="border-b border-neutral-100 px-5 py-3">
          <p className={cardTitle}>{t("buy.restockTitle")}</p>
          <p className="mt-1 text-xs text-neutral-500">{t("buy.restockNote")}</p>
        </header>
        {restock.length === 0 ? (
          <p className="px-5 py-4 text-sm text-neutral-600">{t("buy.restockClean")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-[0.12em] text-neutral-500">
                  <th className="px-5 py-2 font-medium">{t("buy.col.item")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("buy.col.sold")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("buy.col.stock")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("buy.col.incoming")}</th>
                  <th className="px-5 py-2 text-right font-medium">{t("buy.col.suggested")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {restock.slice(0, 50).map((r) => (
                  <tr key={r.variantId}>
                    <td className="px-5 py-2 text-neutral-900">{r.title}</td>
                    <td className="px-3 py-2 text-right font-mono text-neutral-600">{r.units30}</td>
                    <td className="px-3 py-2 text-right font-mono text-neutral-600">{r.stock}</td>
                    <td className="px-3 py-2 text-right font-mono text-neutral-600">{r.incoming}</td>
                    <td className="px-5 py-2 text-right font-mono font-semibold text-neutral-900">{r.suggested}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canManage && (
        <section className={`${card} p-5`}>
          <p className={cardTitle}>{t("buy.newTitle")}</p>
          {vendors.length === 0 ? (
            <p className="mt-2 text-sm text-neutral-600">{t("buy.needVendor")}</p>
          ) : (
            <PurchaseForm
              storeId={storeId}
              vendors={vendors.map((v) => ({ id: v.id, name: v.name }))}
              variants={variants.map((v) => ({ id: v.id, label: nameOf(v), cost: v.cost?.toNumber() ?? null }))}
              suggestions={restock.slice(0, 50).map((r) => ({ variantId: r.variantId, quantity: r.suggested, cost: r.cost }))}
            />
          )}
        </section>
      )}

      <section className={card}>
        <header className="border-b border-neutral-100 px-5 py-3">
          <p className={cardTitle}>{t("buy.listTitle")}</p>
        </header>
        {purchases.length === 0 ? (
          <EmptyState title={t("buy.listEmpty")}>{t("buy.listEmptyBody")}</EmptyState>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {purchases.map((p) => {
              const status = p.status as PurchaseStatus;
              const open = status === "ordered" || status === "partial";
              const units = p.items.reduce((s, i) => s + i.quantity, 0);
              const received = p.items.reduce((s, i) => s + i.received, 0);
              const total = p.items.reduce((s, i) => s + i.quantity * i.unitCost.toNumber(), 0) + p.shippingCost.toNumber();
              const late = open && p.expectedAt !== null && p.expectedAt.toISOString().slice(0, 10) < todayKey;
              return (
                <li key={p.id} className="px-5 py-3">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center gap-3 text-sm">
                      <span className="font-medium text-neutral-900">{t("buy.number", { number: p.number })}</span>
                      <span className="min-w-24 flex-1 truncate text-neutral-600">{p.vendor.name}</span>
                      <span className="text-xs text-neutral-600">{t("buy.received", { received, units })}</span>
                      <span className="font-mono text-xs text-neutral-900">{money.format(total)}</span>
                      {p.expectedAt && open && (
                        <span className={`text-xs ${late ? "font-semibold text-red-700" : "text-neutral-600"}`}>{t(late ? "buy.late" : "buy.expected", { date: dateOnly.format(p.expectedAt) })}</span>
                      )}
                      <span className={`rounded-full px-2 py-0.5 text-[11px] ${STATUS_TONE[status]}`}>{t(`buy.status.${status}`)}</span>
                    </summary>
                    {p.notes && <p className="mt-3 whitespace-pre-wrap text-xs text-neutral-600">{p.notes}</p>}
                    <ReceivePanel
                      storeId={storeId}
                      purchaseId={p.id}
                      canManage={canManage && open}
                      canCancel={status === "ordered"}
                      shippingCost={p.shippingCost.toNumber()}
                      units={units}
                      locale={locale}
                      currency={money.resolvedOptions().currency ?? "USD"}
                      items={p.items.map((i) => ({ id: i.id, title: i.title, quantity: i.quantity, received: i.received, unitCost: i.unitCost.toNumber() }))}
                    />
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={card}>
        <header className="border-b border-neutral-100 px-5 py-3">
          <p className={cardTitle}>{t("buy.vendorsTitle")}</p>
        </header>
        <ul className="divide-y divide-neutral-100">
          {vendors.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-neutral-900">{v.name}</p>
                <p className="text-xs text-neutral-600">
                  {[v.contactName, v.email, v.phone, v.leadTimeDays !== null ? t("buy.leadDays", { count: v.leadTimeDays }) : null].filter(Boolean).join(" · ")}
                </p>
                {v.notes && <p className="text-xs text-neutral-500">{v.notes}</p>}
              </div>
              {canManage && <ArchiveVendorButton storeId={storeId} id={v.id} />}
            </li>
          ))}
        </ul>
        {canManage && (
          <div className="border-t border-neutral-100 p-5">
            <VendorForm storeId={storeId} />
          </div>
        )}
      </section>
    </div>
  );
}
