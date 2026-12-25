import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { getLocale, getT } from "@/lib/i18n/server";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { summarizeReturns } from "@/lib/returns/summary";

// Returns Agent: qué se devolvió de las órdenes de los últimos 90 días. Solo lee.
const DAYS = 90;
const card = "rounded-2xl border border-neutral-200 bg-white";
const cardTitle = "text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500";

export default async function ReturnsPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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

  const since = new Date();
  since.setUTCDate(since.getUTCDate() - DAYS);
  const orders = await prisma.order.findMany({
    where: { storeId, placedAt: { gte: since } },
    orderBy: { placedAt: "desc" },
    select: {
      id: true,
      name: true,
      currency: true,
      refunds: { select: { amount: true, refundedAt: true } },
      lineItems: {
        select: {
          quantity: true,
          refundLines: { select: { quantity: true, subtotal: true } },
          variant: { select: { id: true, title: true, product: { select: { id: true, title: true } } } },
        },
      },
    },
  });

  const r = summarizeReturns(
    orders.map((o) => ({
      refundedAmount: o.refunds.reduce((s, x) => s + x.amount.toNumber(), 0),
      lines: o.lineItems.map((l) => ({
        productId: l.variant?.product.id ?? null,
        product: l.variant?.product.title ?? null,
        variantId: l.variant?.id ?? null,
        variant: l.variant?.title ?? null,
        sold: l.quantity,
        returned: l.refundLines.reduce((s, x) => s + x.quantity, 0),
        refunded: l.refundLines.reduce((s, x) => s + x.subtotal.toNumber(), 0),
      })),
    }))
  );
  const recent = orders
    .flatMap((o) => o.refunds.map((x) => ({ order: o.name, amount: x.amount.toNumber(), at: x.refundedAt })))
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 10);

  const locale = (await getLocale()) === "en" ? "en-US" : "es-DO";
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: orders[0]?.currency ?? "USD" });
  const tables = [
    { key: "products", title: t("returns.byProduct"), rows: r.products },
    { key: "variants", title: t("returns.byVariant"), rows: r.variants },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={t("returns.eyebrow")} title={t("nav.returns")} subtitle={t("returns.subtitle", { days: DAYS })} />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: t("returns.returned"), value: r.returned.toLocaleString(locale) },
          { label: t("returns.rate"), value: r.pct === null ? "—" : `${r.pct}%` },
          { label: t("returns.refunded"), value: money.format(r.refundedAmount) },
          { label: t("returns.orders"), value: t("returns.ordersOf", { count: r.ordersWithRefund, total: r.orders }) },
        ].map((k) => (
          <div key={k.label} className={`${card} p-4`}>
            <p className="font-mono text-2xl font-semibold text-neutral-900">{k.value}</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.12em] text-neutral-500">{k.label}</p>
          </div>
        ))}
      </section>

      {r.ordersWithRefund === 0 ? (
        <section className={card}>
          <EmptyState title={t(r.orders === 0 ? "returns.noOrdersTitle" : "returns.emptyTitle")}>
            {r.orders === 0 ? t("returns.noOrdersBody") : t("returns.emptyBody", { total: r.orders, days: DAYS })}
          </EmptyState>
        </section>
      ) : (
        <>
          {tables
            .filter((x) => x.rows.length > 0)
            .map((x) => (
              <section key={x.key} className={`${card} p-5`}>
                <p className={cardTitle}>{x.title}</p>
                <ul className="mt-3 divide-y divide-neutral-100">
                  {x.rows.slice(0, 15).map((row) => (
                    <li key={row.id} className="flex flex-wrap gap-3 py-2 text-xs text-neutral-600">
                      <span className="min-w-0 flex-1 text-neutral-900">
                        {row.title}
                        {row.variant ? ` · ${row.variant}` : ""}
                      </span>
                      <span>{t("returns.units", { count: row.returned, sold: row.sold })}</span>
                      <span className="font-mono">{row.pct}%</span>
                      <span className="font-mono">{money.format(row.refunded)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          {recent.length > 0 && (
            <section className={`${card} p-5`}>
              <p className={cardTitle}>{t("returns.recent")}</p>
              <ul className="mt-3 divide-y divide-neutral-100">
                {recent.map((x, i) => (
                  <li key={i} className="flex gap-3 py-2 text-xs text-neutral-600">
                    <span className="flex-1 text-neutral-900">{x.order}</span>
                    <span>{x.at.toLocaleDateString(locale)}</span>
                    <span className="font-mono">{money.format(x.amount)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="text-[11px] text-neutral-400">{t("returns.note")}</p>
        </>
      )}
    </div>
  );
}
