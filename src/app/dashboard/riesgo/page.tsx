import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { getT } from "@/lib/i18n/server";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { scoreOrders } from "@/lib/risk/fraud";
import { checkCompliance } from "@/lib/risk/compliance";
import { buildEvidence } from "@/lib/risk/evidence";

// Riesgo y Cumplimiento: órdenes con señales de fraude (90 días), productos con frases de riesgo y
// el expediente de una orden para responder un contracargo. Solo lee.

const card = "rounded-2xl border border-neutral-200 bg-white";
const cardTitle = "text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500";

export default async function RiskPage({ searchParams }: { searchParams: Promise<{ store?: string; order?: string }> }) {
  const { store: requestedStoreId, order: orderId } = await searchParams;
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
  if (!hasCapability(grants, storeId, CAPABILITIES.storeRead)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
        {t("common.noAccessStore")}
      </div>
    );
  }
  // Las órdenes y los datos del cliente piden su propio permiso.
  const canOrders = hasCapability(grants, storeId, CAPABILITIES.ordersRead);

  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 90);

  const [orders, products, detail] = await Promise.all([
    canOrders
      ? prisma.order.findMany({
          where: { storeId, placedAt: { gte: since } },
          orderBy: { placedAt: "desc" },
          take: 1000,
          select: {
            id: true,
            name: true,
            customerId: true,
            totalPrice: true,
            currency: true,
            placedAt: true,
            lineItems: { select: { variantId: true, quantity: true } },
            transactions: { select: { status: true } },
            _count: { select: { refunds: true } },
          },
        })
      : [],
    prisma.product.findMany({
      where: { storeId, NOT: { status: "ARCHIVED" } },
      take: 300,
      select: { id: true, title: true, raw: true },
    }),
    canOrders && orderId
      ? prisma.order.findFirst({
          where: { id: orderId, storeId },
          select: {
            id: true,
            name: true,
            placedAt: true,
            totalPrice: true,
            currency: true,
            financialStatus: true,
            customerId: true,
            customer: { select: { name: true, email: true } },
            lineItems: { select: { quantity: true, variant: { select: { title: true, product: { select: { title: true } } } } } },
            transactions: { select: { kind: true, status: true, gateway: true, amount: true, processedAt: true } },
            refunds: { select: { amount: true, refundedAt: true } },
            supplierOrders: {
              select: {
                fulfillments: {
                  select: { shipment: { select: { carrier: true, trackingNumber: true, actualDelivery: true } } },
                },
              },
            },
          },
        })
      : null,
  ]);

  const flagged = scoreOrders(
    orders.map((o) => ({
      id: o.id,
      customerId: o.customerId,
      total: o.totalPrice.toNumber(),
      currency: o.currency,
      placedAt: o.placedAt,
      lines: o.lineItems,
      transactions: o.transactions,
      refunded: o._count.refunds > 0,
    })),
  ).slice(0, 25);
  const orderById = new Map(orders.map((o) => [o.id, o]));

  const risky = products
    .map((p) => ({ id: p.id, title: p.title, findings: checkCompliance(p) }))
    .filter((p) => p.findings.length > 0);

  const evidence = detail
    ? buildEvidence(
        {
          name: detail.name,
          placedAt: detail.placedAt,
          total: detail.totalPrice.toNumber(),
          currency: detail.currency,
          financialStatus: detail.financialStatus,
          customerName: detail.customer?.name ?? null,
          customerEmail: detail.customer?.email ?? null,
          priorOrders: detail.customerId
            ? await prisma.order.count({
                where: { storeId, customerId: detail.customerId, placedAt: { lt: detail.placedAt } },
              })
            : 0,
          lines: detail.lineItems.map((l) => ({
            title: l.variant ? [l.variant.product.title, l.variant.title].filter(Boolean).join(" · ") : "?",
            quantity: l.quantity,
          })),
          transactions: detail.transactions.map((x) => ({ ...x, amount: x.amount.toNumber() })),
          refunds: detail.refunds.map((r) => ({ amount: r.amount.toNumber(), refundedAt: r.refundedAt })),
          shipments: detail.supplierOrders.flatMap((s) =>
            s.fulfillments.flatMap((f) =>
              f.shipment
                ? [{ carrier: f.shipment.carrier, trackingNumber: f.shipment.trackingNumber, deliveredAt: f.shipment.actualDelivery }]
                : [],
            ),
          ),
        },
        t,
      )
    : null;

  const q = `?store=${storeId}`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={t("risk.eyebrow")} title={t("nav.risk")} subtitle={t("risk.subtitle")} />

      {orders.length > 0 && (
        <form action="/dashboard/riesgo" className={`${card} flex flex-wrap items-center gap-3 px-5 py-3`}>
          <input type="hidden" name="store" value={storeId} />
          <label htmlFor="order" className="text-xs text-neutral-600">
            {t("risk.pickOrder")}
          </label>
          <select id="order" name="order" defaultValue={orderId} className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-xs">
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <button type="submit" className="rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white">
            {t("risk.buildEvidence")}
          </button>
        </form>
      )}

      {evidence && (
        <section className={`${card} p-5`}>
          <div className="flex items-center justify-between gap-3">
            <p className={cardTitle}>{t("risk.evidenceTitle")}</p>
            <Link href={`/dashboard/riesgo${q}`} className="text-[11px] font-medium text-neutral-600 hover:underline">
              {t("common.close")}
            </Link>
          </div>
          <p className="mt-1 text-xs text-neutral-500">{t("risk.evidenceHint")}</p>
          <textarea
            readOnly
            value={evidence}
            rows={18}
            className="mt-3 w-full rounded-lg border border-neutral-200 bg-neutral-50 p-3 font-mono text-xs text-neutral-800"
          />
        </section>
      )}

      <section className={card}>
        <header className="border-b border-neutral-100 px-5 py-3">
          <p className={cardTitle}>{t("risk.fraudTitle")}</p>
        </header>
        {flagged.length === 0 ? (
          <EmptyState title={t(orders.length ? "risk.fraudClean" : "risk.noOrders")}>
            {t(orders.length ? "risk.fraudCleanBody" : "risk.noOrdersBody")}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {flagged.map((f) => {
              const o = orderById.get(f.orderId)!;
              return (
                <li key={f.orderId} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <span className="font-medium text-neutral-900">{o.name}</span>
                  <span className="font-mono text-xs text-neutral-500">
                    {o.currency} {o.totalPrice.toNumber().toFixed(2)}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${f.level === "alta" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}
                  >
                    {t(f.level === "alta" ? "risk.high" : "risk.medium")}
                  </span>
                  <span className="min-w-0 flex-1 text-xs text-neutral-600">
                    {f.signals.map((s) => t(`risk.signal.${s.code}`, { count: s.count })).join(" · ")}
                  </span>
                  <Link href={`/dashboard/riesgo${q}&order=${f.orderId}`} className="text-xs font-medium text-neutral-900 hover:underline">
                    {t("risk.buildEvidence")}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={card}>
        <header className="border-b border-neutral-100 px-5 py-3">
          <p className={cardTitle}>{t("risk.complianceTitle")}</p>
        </header>
        {risky.length === 0 ? (
          <EmptyState title={t(products.length ? "risk.complianceClean" : "risk.noProducts")}>
            {t("risk.complianceNote")}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {risky.map((p) => (
              <li key={p.id} className="px-5 py-3">
                <Link href={`/dashboard/products/${p.id}${q}`} className="text-sm font-medium text-neutral-900 hover:underline">
                  {p.title}
                </Link>
                {p.findings.map((f) => (
                  <p key={f.code} className="text-xs text-neutral-600">
                    {t(`risk.rule.${f.code}`)}: “{f.match}”
                  </p>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
