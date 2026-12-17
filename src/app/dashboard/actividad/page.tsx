import { PageHeader } from "@/components/dashboard/ui/PageHeader";
import { LiveTicker } from "@/components/orchestrator/LiveTicker";
import { SampleBadge } from "@/components/orchestrator/SampleBadge";

// Datos y Observabilidad (módulo 06) + Agent Activity Log: cada acción de cada agente, con su
// resultado y quién la decidió. Datos de ejemplo; se alimentará de AuditLog (acciones agent.*)
// y de AgentRun cuando exista.

type RunStatus = "auto" | "aprobado" | "esperando" | "escalado" | "error";
const STATUS_TONE: Record<RunStatus, string> = {
  auto: "bg-lime-100 text-lime-800",
  aprobado: "bg-sky-50 text-sky-700",
  esperando: "bg-amber-50 text-amber-700",
  escalado: "bg-pink-50 text-pink-700",
  error: "bg-red-50 text-red-700",
};

type Run = { time: string; agent: string; module: string; action: string; status: RunStatus };

const RUNS: Run[] = [
  { time: "07:00", agent: "P&L Agent", module: "Finanzas", action: "Cerró el día: $14,971 ingresos · $4,449 utilidad neta", status: "auto" },
  { time: "06:58", agent: "Command Agent", module: "Cerebro", action: "Envió el brief diario con 3 decisiones", status: "esperando" },
  { time: "06:45", agent: "Meta Ads Agent", module: "Marketing", action: "Lanzó 2 creativos aprobados en “Rescate del sofá”", status: "aprobado" },
  { time: "06:41", agent: "Spend Guard Agent", module: "Riesgo", action: "Bloqueó subida de presupuesto por encima del límite diario", status: "escalado" },
  { time: "06:12", agent: "Hook Agent", module: "Estudio Creativo", action: "Escribió 6 hooks a partir de 260 reseñas", status: "auto" },
  { time: "06:10", agent: "UGC Agent", module: "Estudio Creativo", action: "Generó 2 guiones de 15 s", status: "esperando" },
  { time: "05:52", agent: "Pricing Agent", module: "Producto y Oferta", action: "Propuso bundle 2x1 para Pet Hair Remover Roller", status: "esperando" },
  { time: "05:41", agent: "Competitor Agent", module: "Investigación", action: "Encontró 7 hooks virales de la competencia", status: "auto" },
  { time: "05:34", agent: "Trend Agent", module: "Investigación", action: "Detectó Galaxy Star Projector subiendo 2.57×", status: "auto" },
  { time: "03:20", agent: "Tracking Agent", module: "Operaciones", action: "No pudo sincronizar 3 guías con 17track", status: "error" },
  { time: "02:05", agent: "Returns Agent", module: "Operaciones", action: "Reembolso parcial 50% en orden #10441", status: "aprobado" },
  { time: "01:15", agent: "Anomaly Agent", module: "Inteligencia", action: "Alerta: reembolsos de Galaxy Star Projector al 19%", status: "escalado" },
];

const SUMMARY = [
  { label: "Ejecuciones hoy", value: "214" },
  { label: "Resueltas solas", value: "86%" },
  { label: "Escaladas a ti", value: "9" },
  { label: "Errores", value: "3" },
];

const PANELS = [
  { title: "Ingresos y utilidad", lines: [["Ingresos 7 d", "$98.2k"], ["Utilidad 7 d", "$27.9k"], ["Margen", "28%"]] },
  { title: "Anuncios y ROAS", lines: [["Gasto 7 d", "$34.6k"], ["ROAS", "2.84×"], ["Equilibrio", "1.30×"]] },
  { title: "Órdenes y entrega", lines: [["Órdenes 7 d", "1,486"], ["Enviadas < 48 h", "94%"], ["Entrega promedio", "8.2 días"]] },
  { title: "Agentes", lines: [["Activos", "12 de 52"], ["Tiempo humano ahorrado", "~31 h"], ["Costo IA hoy", "$4.10"]] },
];

const MODULE_FILTERS = ["Todos", "Cerebro", "Investigación", "Estudio Creativo", "Marketing", "Operaciones", "Finanzas", "Riesgo"];

export default function ActivityPage() {
  return (
    <div className="flex flex-col gap-6">
      <LiveTicker />

      <PageHeader
        eyebrow="Datos y Observabilidad · 06"
        title="Actividad de agentes"
        subtitle="Cada acción de cada agente: qué hizo, cuándo y quién la decidió — el agente solo o tú."
        action={<SampleBadge />}
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {SUMMARY.map((k) => (
          <div key={k.label} className="rounded-2xl border border-neutral-200 bg-white p-4">
            <p className="font-mono text-2xl font-semibold text-neutral-900">{k.value}</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.12em] text-neutral-500">{k.label}</p>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {PANELS.map((p) => (
          <div key={p.title} className="rounded-2xl border border-neutral-200 bg-white p-4">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{p.title}</p>
            <ul className="flex flex-col gap-1">
              {p.lines.map(([k, v]) => (
                <li key={k} className="flex justify-between text-xs">
                  <span className="text-neutral-500">{k}</span>
                  <span className="font-mono font-semibold text-neutral-900">{v}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-neutral-200 bg-white">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-5 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Registro de actividad · hoy</p>
          <div className="flex flex-wrap gap-1.5">
            {MODULE_FILTERS.map((f, i) => (
              <span
                key={f}
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${i === 0 ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600"}`}
              >
                {f}
              </span>
            ))}
          </div>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-[0.12em] text-neutral-400">
                <th className="px-5 py-2 font-medium">Hora</th>
                <th className="px-3 py-2 font-medium">Agente</th>
                <th className="px-3 py-2 font-medium">Módulo</th>
                <th className="px-3 py-2 font-medium">Acción</th>
                <th className="px-5 py-2 text-right font-medium">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {RUNS.map((r) => (
                <tr key={r.time + r.agent}>
                  <td className="px-5 py-2 font-mono text-[11px] text-neutral-500">{r.time}</td>
                  <td className="px-3 py-2 font-medium text-neutral-900">{r.agent}</td>
                  <td className="px-3 py-2 text-xs text-neutral-500">{r.module}</td>
                  <td className="px-3 py-2 text-xs text-neutral-700">{r.action}</td>
                  <td className="px-5 py-2 text-right">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_TONE[r.status]}`}>{r.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-neutral-100 px-5 py-2.5 text-[11px] text-neutral-400">
          “auto”: el agente actuó solo dentro de sus permisos · “esperando”: necesita tu firma · “escalado”: un guardián lo frenó.
        </p>
      </section>
    </div>
  );
}
