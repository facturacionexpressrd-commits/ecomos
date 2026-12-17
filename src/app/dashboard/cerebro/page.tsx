import Link from "next/link";
import { PageHeader } from "@/components/dashboard/ui/PageHeader";
import { LiveTicker } from "@/components/orchestrator/LiveTicker";
import { SampleBadge } from "@/components/orchestrator/SampleBadge";
import { Terminal, ListTodo, ShieldCheck, Bell, ArrowRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";

// El Cerebro (módulo 03 del sistema ReStructure): el centro de mando que recibe cada tarea,
// la reparte entre los 12 módulos y cierra cada mañana con un brief P&L. Vista estática por
// ahora; el grafo y el proceso se alimentarán de AgentRun cuando esa tabla exista.

type BrainAgent = { name: string; role: string; icon: LucideIcon; status: "live" | "setup" };

const BRAIN_AGENTS: BrainAgent[] = [
  { name: "Command Agent", role: "Recibe cada tarea y la reparte al módulo correcto.", icon: Terminal, status: "live" },
  { name: "Task Manager Agent", role: "Ordena prioridades, plazos y dependencias del día.", icon: ListTodo, status: "setup" },
  { name: "Approval Agent", role: "Nada sale sin tu firma: anuncios, precios, reembolsos.", icon: ShieldCheck, status: "setup" },
  { name: "Alert Inbox", role: "Una sola bandeja para lo que necesita tu ojo.", icon: Bell, status: "setup" },
];

type ModuleNode = { label: string; agents: number; status: "live" | "setup" | "soon"; href?: string };

const MODULES: ModuleNode[] = [
  { label: "Investigación", agents: 4, status: "setup", href: "/dashboard/research" },
  { label: "Producto y Oferta", agents: 4, status: "live", href: "/dashboard/products" },
  { label: "Suministro", agents: 5, status: "live", href: "/dashboard/orders" },
  { label: "Estudio Creativo", agents: 4, status: "setup", href: "/dashboard/estudio-creativo" },
  { label: "Marketing", agents: 6, status: "live", href: "/dashboard/meta/campaigns" },
  { label: "Comercio / CRO", agents: 4, status: "soon" },
  { label: "Clientes", agents: 3, status: "setup", href: "/dashboard/voz-del-cliente" },
  { label: "Operaciones", agents: 4, status: "live", href: "/dashboard/operations" },
  { label: "Finanzas", agents: 4, status: "live", href: "/dashboard/finanzas" },
  { label: "Inteligencia", agents: 6, status: "live", href: "/dashboard/competitors" },
  { label: "Riesgo", agents: 4, status: "setup" },
  { label: "Datos", agents: 4, status: "setup", href: "/dashboard/actividad" },
];

const NODE_FILL: Record<ModuleNode["status"], string> = {
  live: "#bef264",
  setup: "#fcd34d",
  soon: "#e5e5e5",
};

type Step = { time: string; module: string; action: string; output: string; href: string; human?: boolean };

// El proceso diario, de punta a punta, tal como corre en el sistema del video.
const PROCESS: Step[] = [
  { time: "05:30", module: "Investigación", action: "Trend, Competitor y Demand Agent escanean TikTok, Meta Ad Library y Google Trends.", output: "Productos en ascenso + hooks virales de la competencia", href: "/dashboard/competitors" },
  { time: "05:50", module: "Producto y Oferta", action: "Puntúa cada candidato, calcula margen real y arma la oferta (precio, bundle, garantía).", output: "Ganadores, mantener o cortar por SKU", href: "/dashboard/products" },
  { time: "06:10", module: "Estudio Creativo", action: "Creative Strategist, Hook y UGC Agent escriben hooks, ángulos y conceptos de video por producto.", output: "Ideas listas para enviar a la cola de aprobación", href: "/dashboard/estudio-creativo" },
  { time: "06:40", module: "Cola de aprobación", action: "Tú das luz verde a creativos, presupuestos y precios. Nada sale sin tu firma.", output: "Lo aprobado pasa a Marketing", href: "/dashboard/approvals", human: true },
  { time: "06:45", module: "Marketing", action: "Meta Ads Agent lanza los aprobados y escala lo que pasa el punto de equilibrio.", output: "Campañas en vivo dentro del límite de Spend Guard", href: "/dashboard/meta/campaigns" },
  { time: "Todo el día", module: "Operaciones", action: "Order, Fulfillment, Tracking y Returns Agent: pago → proveedor → guía → email al cliente.", output: "Órdenes procesadas; solo las excepciones llegan a ti", href: "/dashboard/operations" },
  { time: "Todo el día", module: "Inteligencia", action: "BA, Attribution y Anomaly Agent: qué se vende, qué anuncio lo vendió, qué se rompió.", output: "Alertas en la bandeja del Cerebro", href: "/dashboard/actividad" },
  { time: "07:00", module: "Finanzas → Cerebro", action: "Finance y P&L Agent cierran el día y el Cerebro escribe el brief de una página.", output: "Qué vendió, qué costó, utilidad neta y 3 decisiones para aprobar", href: "/dashboard/finanzas", human: true },
];

export default function BrainPage() {
  const cx = 300;
  const cy = 300;
  const r = 215;
  const nodes = MODULES.map((m, i) => {
    const a = (i / MODULES.length) * Math.PI * 2 - Math.PI / 2;
    return { ...m, x: Math.round((cx + r * Math.cos(a)) * 10) / 10, y: Math.round((cy + r * Math.sin(a)) * 10) / 10 };
  });

  return (
    <div className="flex flex-col gap-6">
      <LiveTicker />

      <PageHeader
        eyebrow="Orquestador · 03"
        title="El Cerebro · Centro de mando"
        subtitle="Cada tarea empieza aquí. Cada mañana termina en un brief P&L de una sola página."
        action={<SampleBadge />}
      />

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {BRAIN_AGENTS.map((a) => {
          const Icon = a.icon;
          return (
            <div key={a.name} className="rounded-2xl border border-neutral-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-neutral-900 text-lime-300">
                  <Icon size={15} />
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    a.status === "live" ? "bg-lime-100 text-lime-800" : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {a.status === "live" ? "en vivo" : "configurando"}
                </span>
              </div>
              <p className="mt-3 text-sm font-semibold text-neutral-900">{a.name}</p>
              <p className="mt-1 text-xs text-neutral-500">{a.role}</p>
            </div>
          );
        })}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="rounded-2xl border border-neutral-200 bg-white p-5">
          <header className="mb-2 flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
              Red de agentes · 12 módulos
            </p>
            <span className="flex items-center gap-3 text-[10px] text-neutral-500">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-lime-300" />en vivo</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-300" />configurando</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-neutral-200" />pronto</span>
            </span>
          </header>
          <svg viewBox="0 0 600 600" className="mx-auto w-full max-w-[560px]" role="img" aria-label="Grafo del orquestador con los 12 módulos">
            {nodes.map((n) => (
              <line key={`l-${n.label}`} x1={cx} y1={cy} x2={n.x} y2={n.y} stroke="#d4d4d4" strokeWidth={1.2} strokeDasharray={n.status === "soon" ? "4 4" : undefined} />
            ))}
            <circle cx={cx} cy={cy} r={62} fill="#0a0a0a" />
            <circle cx={cx} cy={cy} r={70} fill="none" stroke="#bef264" strokeWidth={2} />
            <text x={cx} y={cy - 4} textAnchor="middle" fill="#bef264" fontSize={15} fontWeight={600}>Jev</text>
            <text x={cx} y={cy + 15} textAnchor="middle" fill="#a3a3a3" fontSize={10}>Orquestador</text>
            {nodes.map((n) => (
              <g key={n.label}>
                <circle cx={n.x} cy={n.y} r={22} fill={NODE_FILL[n.status]} stroke="#171717" strokeWidth={1} />
                <text x={n.x} y={n.y + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="#171717">{n.agents}</text>
                <text x={n.x} y={n.y + 38} textAnchor="middle" fontSize={11} fill="#404040">{n.label}</text>
              </g>
            ))}
          </svg>
          <p className="text-center text-[11px] text-neutral-400">El número en cada nodo es la cantidad de agentes del módulo.</p>
        </section>

        <section className="rounded-2xl border border-neutral-200 bg-white">
          <header className="flex items-center justify-between border-b border-neutral-100 px-5 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
              El proceso diario · de punta a punta
            </p>
            <span className="text-[11px] text-neutral-400">2 pasos requieren tu firma</span>
          </header>
          <ol className="divide-y divide-neutral-100">
            {PROCESS.map((s, i) => (
              <li key={s.module + s.time} className="flex items-start gap-3 px-5 py-3">
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                    s.human ? "bg-lime-300 text-neutral-950" : "bg-neutral-900 text-white"
                  }`}
                >
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-neutral-900">{s.module}</p>
                    <span className="font-mono text-[10px] text-neutral-400">{s.time}</span>
                    {s.human && (
                      <span className="rounded-full bg-lime-100 px-2 py-0.5 text-[10px] font-semibold text-lime-800">tú decides</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-neutral-600">{s.action}</p>
                  <p className="mt-1 text-[11px] text-neutral-400">→ {s.output}</p>
                </div>
                <Link href={s.href} className="mt-0.5 shrink-0 rounded-full p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900" aria-label={`Abrir ${s.module}`}>
                  <ArrowRight size={14} />
                </Link>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
