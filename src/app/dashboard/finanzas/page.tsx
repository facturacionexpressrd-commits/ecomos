import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { LiveTicker } from "@/components/orchestrator/LiveTicker";
import { ApprovalQueue, type PendingApproval } from "@/components/orchestrator/ApprovalQueue";
import { EXECUTORS } from "@/lib/approval/decide";
import { buildPeriodPnl, productMargins } from "@/lib/finance/period-pnl";
import { loadAdSpend } from "@/lib/finance/load-ad-spend";
import { spendByChannel, CHANNEL_LABEL } from "@/lib/finance/ad-spend";
import { projectNext } from "@/lib/finance/projection";
import { SpendCapForm } from "@/components/orchestrator/SpendCapForm";

// Finanzas: el brief de una página con datos reales de la tienda — qué vendió, qué costó, cuánto
// quedó y qué decidir. Ventana fija de 7 días para ingresos, costos y pauta (la misma para todo).
// Fuentes: DailyFinancialMetric (trabajo nocturno), MetaSpendDaily, OrderLineItem + costo por
// variante, y ApprovalAction pendientes.

const WINDOW_DAYS = 7;
const PRIORITY_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const toNum = (d: { toNumber: () => number } | null | undefined) => (d ? d.toNumber() : 0);

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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
  if (!hasCapability(grants, storeId, CAPABILITIES.storeRead)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
        No tienes acceso a esta tienda.
      </div>
    );
  }
  const canDecide = hasCapability(grants, storeId, CAPABILITIES.approvalsDecide);
  const canManageAds = hasCapability(grants, storeId, CAPABILITIES.campaignsManage);

  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCDate(since.getUTCDate() - (WINDOW_DAYS - 1));

  // Base de la proyección: los 14 días completos anteriores a hoy.
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const since14 = new Date(todayStart);
  since14.setUTCDate(since14.getUTCDate() - 14);

  const [store, metrics, spend, lines, latestOrder, pending, variantsMissingCost, metrics14, spend14] = await Promise.all([
    prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { name: true, dailyAdSpendCap: true } }),
    prisma.dailyFinancialMetric.findMany({
      where: { storeId, date: { gte: since } },
      select: { date: true, grossRevenue: true, refunds: true, fees: true, cogs: true },
    }),
    loadAdSpend(storeId, { gte: since }),
    prisma.orderLineItem.findMany({
      where: { storeId, order: { placedAt: { gte: since } } },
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
    prisma.dailyFinancialMetric.findMany({
      where: { storeId, date: { gte: since14, lt: todayStart } },
      select: { date: true, grossRevenue: true, refunds: true, fees: true, cogs: true },
    }),
    loadAdSpend(storeId, { gte: since14, lt: todayStart }),
  ]);

  const currency = latestOrder?.currency ?? "USD";
  const fmt = (n: number) =>
    new Intl.NumberFormat("es-DO", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);

  const pnl = buildPeriodPnl(
    metrics.map((m) => ({
      date: m.date,
      grossRevenue: toNum(m.grossRevenue),
      refunds: toNum(m.refunds),
      fees: toNum(m.fees),
      cogs: toNum(m.cogs),
    })),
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
  const unitsSold = margins.reduce((s, m) => s + m.units, 0);

  const pnl14 = buildPeriodPnl(
    metrics14.map((m) => ({
      date: m.date,
      grossRevenue: toNum(m.grossRevenue),
      refunds: toNum(m.refunds),
      fees: toNum(m.fees),
      cogs: toNum(m.cogs),
    })),
    spend14.map((r) => ({ date: r.date, spend: toNum(r.spend) }))
  );
  const projection = projectNext(
    pnl14.daily.map((d) => ({ revenue: d.revenue, net: d.net, adSpend: 0 })).concat([{ revenue: 0, net: 0, adSpend: pnl14.adSpend }])
  );

  const nextActions: PendingApproval[] = pending
    .sort((a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9))
    .slice(0, 5)
    .map((a) => ({ ...a, executes: a.actionType in EXECUTORS }));

  const costs = [
    { label: "Costo de producto", value: pnl.cogs },
    { label: "Pauta (todos los canales)", value: pnl.adSpend },
    { label: "Comisiones de pago", value: pnl.fees },
    { label: "Devoluciones", value: pnl.refunds },
  ];
  const channels = spendByChannel(spend.map((s) => ({ channel: s.channel, spend: toNum(s.spend) })));
  const maxCost = Math.max(1, ...costs.map((c) => c.value));
  const maxDaily = Math.max(1, ...pnl.daily.map((d) => Math.abs(d.net)));
  const hasData = metrics.length > 0 || spend.length > 0;

  return (
    <div className="flex flex-col gap-6">
      <LiveTicker storeId={storeId} />

      <PageHeader
        eyebrow={`Finanzas · ${store.name}`}
        title="Utilidad, no ingresos"
        subtitle="Qué vendió, qué costó, cuánto quedó de verdad — y qué decidir ahora."
        action={
          <span className="rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-medium text-white">
            Últimos {WINDOW_DAYS} días · datos reales
          </span>
        }
      />

      {!hasData ? (
        <EmptyState title="Todavía no hay cifras">
          El trabajo nocturno calcula ingresos y costos cada mañana a partir de tus órdenes de Shopify. Cuando
          haya ventas sincronizadas, este brief se llena solo.
        </EmptyState>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: "Ingresos", value: fmt(pnl.revenue) },
              { label: "Utilidad neta", value: fmt(pnl.netProfit), negative: pnl.netProfit < 0 },
              { label: "Margen neto", value: pnl.marginPct === null ? "—" : `${pnl.marginPct}%` },
              { label: "Unidades vendidas", value: unitsSold.toLocaleString("es-DO") },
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
                Próximos 14 días · proyección
              </p>
              <span className="text-[11px] text-neutral-400">si se mantiene el ritmo de los últimos 14 días</span>
            </div>
            {projection.activeDays < 3 ? (
              <p className="mt-2 text-xs text-neutral-500">
                Todavía hay muy pocos días con ventas ({projection.activeDays}) para proyectar con sentido.
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  { label: "Ventas", value: projection.revenue, hint: `~${fmt(projection.avgDailyRevenue)} por día` },
                  { label: "Pauta que vas a necesitar", value: projection.adSpend, hint: `~${fmt(projection.avgDailyAdSpend)} por día` },
                  { label: "Utilidad neta", value: projection.net, hint: `~${fmt(projection.avgDailyNet)} por día`, net: true },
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
              {variantsMissingCost} variantes no tienen costo cargado, así que el costo de producto y la utilidad están
              sobrestimados.{" "}
              <Link href={`/dashboard/products?store=${storeId}`} className="font-semibold underline">
                Cargar costos
              </Link>
            </p>
          )}
        </>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
        {hasData && (
          <section className="flex flex-col gap-4 rounded-2xl border border-neutral-200 bg-white p-5">
            <header>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">P&L · últimos {WINDOW_DAYS} días</p>
              <p className="text-xs text-neutral-400">Cerrado por el trabajo de las 7:00 AM (hora de RD)</p>
            </header>

            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">1 · Qué vendió</p>
              {margins.length === 0 ? (
                <p className="py-2 text-xs text-neutral-400">Sin líneas de pedido en la ventana.</p>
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
                <span>Ingresos totales</span>
                <span className="font-mono">{fmt(pnl.revenue)}</span>
              </div>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">2 · Qué costó</p>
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
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-400">Utilidad neta</span>
              <span className="flex items-baseline gap-2">
                <span className={`font-mono text-2xl font-semibold ${pnl.netProfit < 0 ? "text-red-400" : "text-lime-300"}`}>{fmt(pnl.netProfit)}</span>
                {pnl.marginPct !== null && <span className="text-[11px] text-neutral-400">{pnl.marginPct}% margen</span>}
              </span>
            </div>
            <p className="text-[11px] text-neutral-400">
              {channels.length > 0 ? `Pauta por canal: ${channels.map((c) => `${CHANNEL_LABEL[c.channel] ?? c.channel} ${fmt(c.spend)}`).join(" · ")}. ` : ""}
              La pauta se toma en la moneda de cada cuenta. Carga TikTok y Google en{" "}
              <Link href={`/dashboard/canales?store=${storeId}`} className="underline">Canales de pauta</Link>.
            </p>
          </section>
        )}

        <div className="flex flex-col gap-6">
          <ApprovalQueue title="3 · Qué decidir ahora" storeId={storeId} items={nextActions} canDecide={canDecide} />

          <SpendCapForm
            storeId={storeId}
            cap={store.dailyAdSpendCap ? store.dailyAdSpendCap.toNumber() : null}
            canEdit={canManageAds}
          />

          {margins.length > 0 && (
            <section className="rounded-2xl border border-neutral-200 bg-white">
              <header className="flex items-center justify-between border-b border-neutral-100 px-5 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Margen por producto</p>
                <span className="text-[11px] text-neutral-400">ingreso − costo de producto · antes de pauta</span>
              </header>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-[0.12em] text-neutral-400">
                      <th className="px-5 py-2 font-medium">Producto</th>
                      <th className="px-3 py-2 text-right font-medium">Unidades</th>
                      <th className="px-3 py-2 text-right font-medium">Ingresos</th>
                      <th className="px-3 py-2 text-right font-medium">Costo</th>
                      <th className="px-5 py-2 text-right font-medium">Margen bruto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {margins.slice(0, 10).map((m) => (
                      <tr key={m.productId}>
                        <td className="px-5 py-2 text-neutral-800">{m.title}</td>
                        <td className="px-3 py-2 text-right font-mono text-neutral-600">{m.units}</td>
                        <td className="px-3 py-2 text-right font-mono text-neutral-600">{fmt(m.revenue)}</td>
                        <td className="px-3 py-2 text-right font-mono text-neutral-600">
                          {m.missingCost ? <span className="text-amber-700">sin costo</span> : fmt(m.productCost)}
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
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Utilidad neta por día</p>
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
