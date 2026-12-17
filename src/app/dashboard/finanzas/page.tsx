import { PageHeader } from "@/components/dashboard/ui/PageHeader";
import { LiveTicker } from "@/components/orchestrator/LiveTicker";
import { SampleBadge } from "@/components/orchestrator/SampleBadge";
import { GreenLightQueue, type QueueItem } from "@/components/orchestrator/GreenLightQueue";

// Finanzas: Finance, P&L, Cash Flow y Margin Agent. Cierra el día a las 7:00 con el brief de una
// página (qué vendió, qué costó, utilidad neta, qué hacer después). Datos de ejemplo; el resumen
// (/dashboard) ya calcula el P&L real desde DailyMetric + gasto de Meta.

const money = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

const SOLD = [
  { product: "Galaxy Star Projector", orders: 47, revenue: 1880 },
  { product: "Sunset Projection Lamp", orders: 52, revenue: 1715 },
  { product: "Pet Hair Remover Roller", orders: 64, revenue: 1599 },
  { product: "Portable Blender Bottle", orders: 38, revenue: 1330 },
  { product: "Mini Massage Gun", orders: 21, revenue: 1050 },
];
const TOTAL_REVENUE = 14971;

const COSTS = [
  { label: "Costo de producto (CJ, DSers)", value: 3868 },
  { label: "Anuncios (Meta, TikTok)", value: 5171 },
  { label: "Comisiones de pago", value: 577 },
  { label: "Reembolsos", value: 906 },
];
const NET = TOTAL_REVENUE - COSTS.reduce((s, c) => s + c.value, 0);
const MARGIN = Math.round((NET / TOTAL_REVENUE) * 100);

type Verdict = "escalar" | "mantener" | "cortar";
const VERDICT_TONE: Record<Verdict, string> = {
  escalar: "bg-lime-100 text-lime-800",
  mantener: "bg-sky-50 text-sky-700",
  cortar: "bg-red-50 text-red-700",
};
// Utilidad real por SKU después de producto, anuncios, comisiones y reembolsos (Margin Agent).
const MARGINS: { product: string; revenue: number; trueProfit: number; verdict: Verdict }[] = [
  { product: "Pet Hair Remover Roller", revenue: 1599, trueProfit: 674, verdict: "escalar" },
  { product: "Sunset Projection Lamp", revenue: 1715, trueProfit: 577, verdict: "escalar" },
  { product: "Portable Blender Bottle", revenue: 1330, trueProfit: 411, verdict: "mantener" },
  { product: "Mini Massage Gun", revenue: 1050, trueProfit: 310, verdict: "mantener" },
  { product: "Galaxy Star Projector", revenue: 1880, trueProfit: -43, verdict: "cortar" },
];

// Proyección de caja a 14 días (Cash Flow Agent): saldo esperado tras pagos a proveedor y anuncios.
const CASH = [8.2, 8.9, 9.4, 8.1, 8.8, 9.9, 10.6, 9.2, 10.1, 11.0, 11.8, 10.4, 11.5, 12.3];

const NEXT: QueueItem[] = [
  { id: "f1", title: "Escalar “Rescate del sofá” a $900/día", meta: "FURR paga 2.5× vs 1.3× de equilibrio", tone: "lime" },
  { id: "f2", title: "Pausar Galaxy Star Projector", meta: "Pierde $43/día · reembolsos 19%", tone: "pink" },
  { id: "f3", title: "Probar el ángulo “satisfactorio”", meta: "Sin explotar en la competencia · ya hay 4 variaciones", tone: "sky" },
];

export default function FinancePage() {
  const cashMax = Math.max(...CASH);
  return (
    <div className="flex flex-col gap-6">
      <LiveTicker />

      <PageHeader
        eyebrow="Finanzas · 4 agentes"
        title="Utilidad, no ingresos"
        subtitle="Qué vendió, qué costó, cuánto quedó de verdad — y qué hacer mañana. Cerrado a las 7:00."
        action={<SampleBadge />}
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Ingresos hoy", value: money(TOTAL_REVENUE) },
          { label: "Utilidad neta", value: money(NET) },
          { label: "Margen neto", value: `${MARGIN}%` },
          { label: "Caja en 14 días", value: "$12.3k" },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-neutral-200 bg-white p-4">
            <p className="font-mono text-2xl font-semibold text-neutral-900">{k.value}</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.12em] text-neutral-500">{k.label}</p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
        <section className="flex flex-col gap-4 rounded-2xl border border-neutral-200 bg-white p-5">
          <header>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">P&L diario · Orquestador</p>
            <p className="text-xs text-neutral-400">hoy 7:00 AM · 1 página</p>
          </header>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">1 · Qué vendió</p>
            <ul className="divide-y divide-neutral-100">
              {SOLD.map((s) => (
                <li key={s.product} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                  <span className="truncate text-neutral-800">{s.product}</span>
                  <span className="flex shrink-0 gap-3 font-mono text-xs text-neutral-500">
                    <span>{s.orders} órdenes</span>
                    <span className="text-neutral-900">{money(s.revenue)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex justify-between border-t border-neutral-100 pt-2 text-sm font-semibold">
              <span>Ingresos totales</span>
              <span className="font-mono">{money(TOTAL_REVENUE)}</span>
            </div>
          </div>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">2 · Qué costó</p>
            <ul className="flex flex-col gap-2">
              {COSTS.map((c) => (
                <li key={c.label} className="grid grid-cols-[1fr_90px_64px] items-center gap-2 text-xs">
                  <span className="text-neutral-600">{c.label}</span>
                  <span className="h-1.5 rounded-full bg-neutral-100">
                    <span className="block h-1.5 rounded-full bg-neutral-800" style={{ width: `${Math.round((c.value / 5171) * 100)}%` }} />
                  </span>
                  <span className="text-right font-mono text-red-600">-{money(c.value)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-neutral-950 px-4 py-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-400">Utilidad neta</span>
            <span className="flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold text-lime-300">{money(NET)}</span>
              <span className="text-[11px] text-neutral-400">{MARGIN}% margen</span>
            </span>
          </div>
        </section>

        <div className="flex flex-col gap-6">
          <GreenLightQueue
            title="3 · Qué hacer después"
            items={NEXT}
            approveLabel="Aprobar"
            approveAllLabel="Aprobar las 3"
            footer="Lo aprobado vuelve al Orquestador, que lo reparte al módulo correcto."
          />

          <section className="rounded-2xl border border-neutral-200 bg-white">
            <header className="flex items-center justify-between border-b border-neutral-100 px-5 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Margen real por producto · Margin Agent</p>
              <span className="text-[11px] text-neutral-400">después de anuncios y reembolsos</span>
            </header>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-[0.12em] text-neutral-400">
                  <th className="px-5 py-2 font-medium">Producto</th>
                  <th className="px-3 py-2 text-right font-medium">Ingresos</th>
                  <th className="px-3 py-2 text-right font-medium">Utilidad real</th>
                  <th className="px-5 py-2 text-right font-medium">Veredicto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {MARGINS.map((m) => (
                  <tr key={m.product} className={m.trueProfit < 0 ? "bg-red-50/40" : undefined}>
                    <td className="px-5 py-2 text-neutral-800">{m.product}</td>
                    <td className="px-3 py-2 text-right font-mono text-neutral-600">{money(m.revenue)}</td>
                    <td className={`px-3 py-2 text-right font-mono font-semibold ${m.trueProfit < 0 ? "text-red-600" : "text-neutral-900"}`}>{money(m.trueProfit)}</td>
                    <td className="px-5 py-2 text-right">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${VERDICT_TONE[m.verdict]}`}>{m.verdict}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="rounded-2xl border border-neutral-200 bg-white p-5">
            <header className="mb-3 flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Caja · próximos 14 días · Cash Flow Agent</p>
              <span className="font-mono text-[11px] text-neutral-400">miles USD</span>
            </header>
            <div className="flex h-28 items-end gap-1.5">
              {CASH.map((v, i) => (
                <div key={i} className="flex flex-1 flex-col items-center gap-1">
                  <div className="w-full rounded-t bg-emerald-400" style={{ height: `${Math.round((v / cashMax) * 96)}px` }} title={`Día ${i + 1}: $${v}k`} />
                  <span className="font-mono text-[9px] text-neutral-400">{i + 1}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-neutral-400">Las caídas son pagos a proveedor; el agente avisa si la caja baja de 5 días de anuncios.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
