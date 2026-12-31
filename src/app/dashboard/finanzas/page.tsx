import { redirect } from "next/navigation";
import { getT, getLocale } from "@/lib/i18n/server";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { LiveTicker } from "@/components/orchestrator/LiveTicker";
import { ApprovalQueue, type PendingApproval } from "@/components/orchestrator/ApprovalQueue";
import { EXECUTORS } from "@/lib/approval/decide";
import { buildPeriodPnl, productMargins } from "@/lib/finance/period-pnl";
import { calendarDay, dayStart } from "@/lib/day";
import { loadPeriodMetrics } from "@/lib/finance/order-days";
import { loadAdSpend } from "@/lib/finance/load-ad-spend";
import { spendByChannel, CHANNEL_LABEL } from "@/lib/finance/ad-spend";
import { projectNext } from "@/lib/finance/projection";
import { CashForm } from "@/components/orchestrator/CashForm";
import { CASH_AUDIT_ACTION, projectCash, readCash, STALE_AFTER_DAYS } from "@/lib/finance/cash-flow";
import { SpendCapForm } from "@/components/orchestrator/SpendCapForm";

// Finanzas: el brief de una página con datos reales de la tienda — qué vendió, qué costó, cuánto
// quedó y qué decidir. El periodo se elige (7, 30 o 60 días) y es el mismo para ingresos, costos y pauta.
// Fuentes: Order y OrderLineItem + costo por variante, gasto de pauta y ApprovalAction pendientes. Todo,
// también la proyección, sale de las órdenes con los costos actuales (loadPeriodMetrics).

// 60 es lo más atrás que Shopify entrega órdenes sin el permiso read_all_orders.
const PERIODS = [7, 30, 60];
const DEFAULT_PERIOD = 30;
const PRIORITY_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const toNum = (d: { toNumber: () => number } | null | undefined) => (d ? d.toNumber() : 0);

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ store?: string; days?: string }> }) {
  const { store: requestedStoreId, days: requestedDays } = await searchParams;
  const days = PERIODS.find((d) => String(d) === requestedDays) ?? DEFAULT_PERIOD;

  const t = await getT();
  const locale = (await getLocale()) === "en" ? "en-US" : "es-DO";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const grants = await loadStoreAccessGrants(user.id);
  if (grants.length === 0) redirect("/dashboard");

  const storeId =
    requestedStoreId && grants.some((g) => g.storeId === requestedStoreId) ? requestedStoreId : grants[0].storeId;
  if (!hasCapability(grants, storeId, CAPABILITIES.storeRead)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
        {t("fin.noAccess")}
      </div>
    );
  }
  const canDecide = hasCapability(grants, storeId, CAPABILITIES.approvalsDecide);
  const canManageAds = hasCapability(grants, storeId, CAPABILITIES.campaignsManage);

  const now = new Date();
  const since = calendarDay(now, -(days - 1));

  // Base de la proyección: los 14 días completos anteriores a hoy.
  const today = calendarDay(now);
  const since14 = calendarDay(now, -14);

  const [store, metrics, spend, lines, latestOrder, pending, variantsMissingCost, metrics14, spend14, cashRow] = await Promise.all([
    prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { name: true, dailyAdSpendCap: true } }),
    loadPeriodMetrics(storeId, dayStart(since)),
    loadAdSpend(storeId, { gte: since }),
    prisma.orderLineItem.findMany({
      where: { storeId, order: { placedAt: { gte: dayStart(since) } } },
      select: {
        quantity: true,
        netAmount: true,
        variant: { select: { cost: true, product: { select: { id: true, title: true } } } },
      },
    }),
    prisma.order.findFirst({ where: { storeId }, orderBy: { placedAt: "desc" }, select: { currency: true } }),
    prisma.approvalAction.findMany({
      where: { storeId, status: "pending" },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, title: true, description: true, priority: true, actionType: true },
    }),
    prisma.productVariant.count({ where: { storeId, cost: null } }),
    loadPeriodMetrics(storeId, dayStart(since14), dayStart(today)),
    loadAdSpend(storeId, { gte: since14, lt: today }),
    prisma.auditLog.findFirst({ where: { storeId, action: CASH_AUDIT_ACTION }, orderBy: { createdAt: "desc" }, select: { metadata: true, createdAt: true } }),
  ]);

  const currency = latestOrder?.currency ?? "USD";
  const fmt = (n: number) =>
    new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(n);

  const pnl = buildPeriodPnl(
    metrics,
    spend.map((s) => ({ date: s.date, spend: toNum(s.spend) }))
  );

  const margins = productMargins(
    lines.flatMap((l) =>
      l.variant?.product
        ? [
            {
              productId: l.variant.product.id,
              title: l.variant.product.title,
              quantity: l.quantity,
              netAmount: toNum(l.netAmount),
              unitCost: l.variant.cost ? l.variant.cost.toNumber() : null,
            },
          ]
        : []
    )
  );
  // Todas las líneas, también las de productos borrados o personalizados que no salen en `margins`.
  const unitsSold = lines.reduce((s, l) => s + l.quantity, 0);

  // Solo lo vendido sin costo infla la utilidad; una variante sin costo que no se vendió, no.
  const unknownCostUnits = metrics.reduce((s, m) => s + m.unknownCostUnits, 0);

  const pnl14 = buildPeriodPnl(
    metrics14,
    spend14.map((r) => ({ date: r.date, spend: toNum(r.spend) }))
  );
  const projection = projectNext(
    pnl14.daily.map((d) => ({ revenue: d.revenue, net: d.net, adSpend: 0 })).concat([{ revenue: 0, net: 0, adSpend: pnl14.adSpend }])
  );

  const cash = cashRow ? readCash(cashRow.metadata) : null;
  const cashAgeDays = cashRow ? Math.floor((now.getTime() - cashRow.createdAt.getTime()) / 86_400_000) : 0;
  // Con menos de 3 días de ventas el ritmo no dice nada: se muestra el saldo, sin proyección.
  const cashFlow = cash && projection.activeDays >= 3 ? projectCash({ ...cash, avgDailyNet: projection.avgDailyNet }) : null;

  const nextActions: PendingApproval[] = pending
    .sort((a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9))
    .slice(0, 5)
    .map((a) => ({ ...a, executes: a.actionType in EXECUTORS }));

  const costs = [
    { label: t("fin.cogs"), value: pnl.cogs },
    { label: t("fin.ads"), value: pnl.adSpend },
    { label: t("fin.fees"), value: pnl.fees },
    { label: t("fin.refunds"), value: pnl.refunds },
  ];
  const channels = spendByChannel(spend.map((s) => ({ channel: s.channel, spend: toNum(s.spend) })));
  const maxCost = Math.max(1, ...costs.map((c) => c.value));
  const maxDaily = Math.max(1, ...pnl.daily.map((d) => Math.abs(d.net)));
  const hasData = metrics.length > 0 || spend.length > 0;

  return (
    <div className="flex flex-col gap-6">
      <LiveTicker storeId={storeId} />

      <PageHeader
        eyebrow={t("fin.eyebrow", { store: store.name })}
        title={t("fin.title")}
        subtitle={t("fin.subtitle")}
        action={
          <nav aria-label={t("fin.period")} className="flex gap-1 rounded-full border border-neutral-200 bg-white p-1">
            {PERIODS.map((d) => (
              <Link
                key={d}
                href={`/dashboard/finanzas?store=${storeId}&days=${d}`}
                aria-current={d === days ? "page" : undefined}
                className={`rounded-full px-3 py-1 text-[11px] font-medium ${d === days ? "bg-neutral-900 text-white" : "text-neutral-600"}`}
              >
                {t("fin.days", { days: d })}
              </Link>
            ))}
          </nav>
        }
      />

      {!hasData ? (
        <EmptyState title={t("fin.emptyTitle")}>
          {t("fin.emptyBody")}
        </EmptyState>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: t("fin.revenue"), value: fmt(pnl.revenue) },
              { label: t("fin.netProfit"), value: fmt(pnl.netProfit), negative: pnl.netProfit < 0 },
              { label: t("fin.margin"), value: pnl.marginPct === null ? "—" : `${pnl.marginPct}%` },
              { label: t("fin.unitsSold"), value: unitsSold.toLocaleString(locale) },
            ].map((k) => (
              <div key={k.label} className="rounded-2xl border border-neutral-200 bg-white p-4">
                <p className={`font-mono text-2xl font-semibold ${k.negative ? "text-red-600" : "text-neutral-900"}`}>{k.value}</p>
                <p className="mt-1 text-[11px] uppercase tracking-[0.12em] text-neutral-500">{k.label}</p>
              </div>
            ))}
          </section>

          <section className="rounded-2xl border border-neutral-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
                {t("fin.projection")}
              </p>
              <span className="text-[11px] text-neutral-400">{t("fin.pace")}</span>
            </div>
            {projection.activeDays < 3 ? (
              <p className="mt-2 text-xs text-neutral-500">
                {t("fin.fewDays", { days: projection.activeDays })}
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  { label: t("fin.sales"), value: projection.revenue, hint: t("fin.perDay", { amount: fmt(projection.avgDailyRevenue) }) },
                  { label: t("fin.adsNeeded"), value: projection.adSpend, hint: t("fin.perDay", { amount: fmt(projection.avgDailyAdSpend) }) },
                  { label: t("fin.netProfit"), value: projection.net, hint: t("fin.perDay", { amount: fmt(projection.avgDailyNet) }), net: true },
                ].map((k) => (
                  <div key={k.label} className="rounded-xl bg-neutral-50 p-3">
                    <p className={`font-mono text-lg font-semibold ${k.net && k.value < 0 ? "text-red-600" : "text-neutral-900"}`}>
                      {fmt(k.value)}
                    </p>
                    <p className="text-[11px] uppercase tracking-[0.12em] text-neutral-500">{k.label}</p>
                    <p className="text-[11px] text-neutral-400">{k.hint}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {variantsMissingCost > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
              {unknownCostUnits > 0
                ? t("fin.missingSold", { count: unknownCostUnits })
                : t("fin.missingUnsold", { count: variantsMissingCost })}{" "}
              <Link href={`/dashboard/products/costos?store=${storeId}`} className="font-semibold underline">
                {t("fin.enterCosts")}
              </Link>
            </p>
          )}
        </>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
        {hasData && (
          <section className="flex flex-col gap-4 rounded-2xl border border-neutral-200 bg-white p-5">
            <header>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">{t("fin.pnl", { days })}</p>
              <p className="text-xs text-neutral-400">{t("fin.closed")}</p>
            </header>

            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{t("fin.sold")}</p>
              {margins.length === 0 ? (
                <p className="py-2 text-xs text-neutral-400">{t("fin.noLines")}</p>
              ) : (
                <ul className="divide-y divide-neutral-100">
                  {margins.slice(0, 5).map((s) => (
                    <li key={s.productId} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                      <span className="truncate text-neutral-800">{s.title}</span>
                      <span className="flex shrink-0 gap-3 font-mono text-xs text-neutral-500">
                        <span>{s.units} u.</span>
                        <span className="text-neutral-900">{fmt(s.revenue)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-2 flex justify-between border-t border-neutral-100 pt-2 text-sm font-semibold">
                <span>{t("fin.totalRevenue")}</span>
                <span className="font-mono">{fmt(pnl.revenue)}</span>
              </div>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{t("fin.spent")}</p>
              <ul className="flex flex-col gap-2">
                {costs.map((c) => (
                  <li key={c.label} className="grid grid-cols-[1fr_90px_80px] items-center gap-2 text-xs">
                    <span className="text-neutral-600">{c.label}</span>
                    <span className="h-1.5 rounded-full bg-neutral-100">
                      <span className="block h-1.5 rounded-full bg-neutral-800" style={{ width: `${Math.round((c.value / maxCost) * 100)}%` }} />
                    </span>
                    <span className="text-right font-mono text-red-600">-{fmt(c.value)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-neutral-950 px-4 py-3">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-400">{t("fin.netProfit")}</span>
              <span className="flex items-baseline gap-2">
                <span className={`font-mono text-2xl font-semibold ${pnl.netProfit < 0 ? "text-red-400" : "text-lime-300"}`}>{fmt(pnl.netProfit)}</span>
                {pnl.marginPct !== null && <span className="text-[11px] text-neutral-400">{pnl.marginPct}% {t("fin.marginPct")}</span>}
              </span>
            </div>
            <p className="text-[11px] text-neutral-400">
              {channels.length > 0 ? `${t("fin.byChannel")} ${channels.map((c) => `${CHANNEL_LABEL[c.channel] ?? c.channel} ${fmt(c.spend)}`).join(" · ")}. ` : ""}
              {t("fin.currencyNote")}{" "}
              <Link href={`/dashboard/canales?store=${storeId}`} className="underline">{t("fin.channels")}</Link>.
            </p>
          </section>
        )}

        <div className="flex flex-col gap-6">
          <ApprovalQueue title={t("fin.decide")} storeId={storeId} items={nextActions} canDecide={canDecide} />

          <section className="rounded-2xl border border-neutral-200 bg-white p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{t("cash.title")}</p>
            <p className="mt-1 text-xs text-neutral-500">{t("cash.help")}</p>
            {cash && !cashFlow && <p className="mt-3 text-xs text-neutral-600">{t("fin.fewDays", { days: projection.activeDays })}</p>}
            {cashFlow && (
              <>
                <div className="mt-3 grid grid-cols-3 gap-3">
                  {cashFlow.points.map((p) => (
                    <div key={p.days} className="rounded-xl bg-neutral-50 p-3">
                      <p className={`font-mono text-lg font-semibold ${p.cash < 0 ? "text-red-600" : "text-neutral-900"}`}>{fmt(p.cash)}</p>
                      <p className="text-[11px] text-neutral-500">{t("cash.inDays", { days: p.days })}</p>
                    </div>
                  ))}
                </div>
                <p className={`mt-3 text-xs ${cashFlow.runwayDays !== null && cashFlow.runwayDays <= 60 ? "font-semibold text-red-700" : "text-neutral-600"}`}>
                  {cashFlow.runwayDays === null ? t("cash.noEnd") : t("cash.runway", { days: cashFlow.runwayDays })}
                </p>
              </>
            )}
            {cash && cashAgeDays > STALE_AFTER_DAYS && <p className="mt-2 text-xs text-amber-800">{t("cash.stale", { days: cashAgeDays })}</p>}
            {canDecide && <CashForm key={cashRow?.createdAt.toISOString() ?? "new"} storeId={storeId} balance={cash?.balance ?? null} monthlyFixed={cash?.monthlyFixed ?? null} />}
          </section>

          <SpendCapForm
            storeId={storeId}
            cap={store.dailyAdSpendCap ? store.dailyAdSpendCap.toNumber() : null}
            canEdit={canManageAds}
          />

          {margins.length > 0 && (
            <section className="rounded-2xl border border-neutral-200 bg-white">
              <header className="flex items-center justify-between border-b border-neutral-100 px-5 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{t("fin.byProduct")}</p>
                <span className="text-[11px] text-neutral-400">{t("fin.beforeAds")}</span>
              </header>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-[0.12em] text-neutral-400">
                      <th className="px-5 py-2 font-medium">{t("fin.col.product")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("fin.col.units")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("fin.revenue")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("fin.col.cost")}</th>
                      <th className="px-5 py-2 text-right font-medium">{t("fin.col.gross")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {margins.slice(0, 10).map((m) => (
                      <tr key={m.productId}>
                        <td className="px-5 py-2 text-neutral-800">{m.title}</td>
                        <td className="px-3 py-2 text-right font-mono text-neutral-600">{m.units}</td>
                        <td className="px-3 py-2 text-right font-mono text-neutral-600">{fmt(m.revenue)}</td>
                        <td className="px-3 py-2 text-right font-mono text-neutral-600">
                          {m.missingCost ? <span className="text-amber-700">{t("fin.noCost")}</span> : fmt(m.productCost)}
                        </td>
                        <td className={`px-5 py-2 text-right font-mono font-semibold ${m.grossProfit < 0 ? "text-red-600" : "text-neutral-900"}`}>
                          {m.missingCost ? "—" : fmt(m.grossProfit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {pnl.daily.length > 0 && (
            <section className="rounded-2xl border border-neutral-200 bg-white p-5">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{t("fin.daily")}</p>
              <div className="flex h-32 items-center gap-2">
                {pnl.daily.map((d) => {
                  const h = Math.round((Math.abs(d.net) / maxDaily) * 56);
                  return (
                    <div key={d.day} className="flex h-full flex-1 flex-col items-center" title={`${d.day}: ${fmt(d.net)}`}>
                      <div className="flex h-1/2 w-full items-end">
                        {d.net >= 0 && <div className="w-full rounded-t bg-emerald-400" style={{ height: `${h}px` }} />}
                      </div>
                      <div className="flex h-1/2 w-full items-start border-t border-neutral-200">
                        {d.net < 0 && <div className="w-full rounded-b bg-red-400" style={{ height: `${h}px` }} />}
                      </div>
                      <span className="mt-1 font-mono text-[9px] text-neutral-400">{d.day.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
