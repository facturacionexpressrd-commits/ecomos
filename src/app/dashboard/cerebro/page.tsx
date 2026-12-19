import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { ACTIVE_META } from "@/lib/meta/status";
import { PageHeader } from "@/components/dashboard/ui/PageHeader";
import { LiveTicker } from "@/components/orchestrator/LiveTicker";
import { brainModules, nightlyState, type ModuleState } from "@/lib/brain";
import { Terminal, ListTodo, ShieldCheck, Bell, ArrowRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";

// El Cerebro (módulo 03): estado REAL del sistema para esta tienda — conexiones, trabajo nocturno,
// decisiones pendientes, incidencias y qué módulos tienen datos. Las reglas viven en src/lib/brain.ts.

const NODE_FILL: Record<ModuleState, string> = { live: "#bef264", setup: "#fcd34d", soon: "#e5e5e5" };
const STATE_ES: Record<ModuleState, string> = { live: "en vivo", setup: "falta configurar", soon: "aún no existe" };
const STATE_TONE: Record<ModuleState, string> = {
  live: "bg-lime-100 text-lime-800",
  setup: "bg-amber-50 text-amber-700",
  soon: "bg-neutral-100 text-neutral-600",
};

type Step = { time: string; module: string; action: string; href: string; human?: boolean };

// El proceso diario del sistema ReStructure, paso a paso; cada paso toma su estado del módulo real.
const PROCESS: Step[] = [
  { time: "05:30", module: "Investigación", action: "Escanea tendencias y competencia; guarda candidatos.", href: "/dashboard/research" },
  { time: "05:50", module: "Producto y Oferta", action: "Catálogo, costos y margen real por producto.", href: "/dashboard/products" },
  { time: "06:10", module: "Estudio Creativo", action: "Claude escribe hooks, ángulos y conceptos de video.", href: "/dashboard/estudio-creativo" },
  { time: "06:40", module: "Aprobaciones", action: "Das luz verde a creativos y presupuestos. Nada sale sin tu firma.", href: "/dashboard/approvals", human: true },
  { time: "06:45", module: "Marketing", action: "Meta lanza lo aprobado y ajusta presupuestos.", href: "/dashboard/meta/campaigns" },
  { time: "Todo el día", module: "Operaciones", action: "Pago → proveedor → guía → cliente; solo las excepciones llegan a ti.", href: "/dashboard/operations" },
  { time: "Todo el día", module: "Inteligencia", action: "Qué anuncio vendió qué; alertas de lo que se rompió.", href: "/dashboard/actividad" },
  { time: "07:00", module: "Finanzas", action: "Cierra el día: qué vendió, qué costó, utilidad neta.", href: "/dashboard/finanzas", human: true },
];

export default async function BrainPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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

  const now = new Date();
  const since7 = new Date(now);
  since7.setUTCDate(since7.getUTCDate() - 7);
  const since30 = new Date(now);
  since30.setUTCDate(since30.getUTCDate() - 30);

  const store = await prisma.store.findUniqueOrThrow({
    where: { id: storeId },
    select: { name: true, organizationId: true },
  });

  const [
    shopifyConnected,
    metaAccounts,
    cj,
    products,
    orders7d,
    metricDays7d,
    spendDays,
    customers,
    watchlist,
    ideas30d,
    auditEvents7d,
    agentChats7d,
    pendingApprovals,
    openExceptions,
    lastNightly,
    alerts24h,
  ] = await Promise.all([
    // Conteo, no select: el token cifrado nunca sale de la base para responder esto.
    prisma.store.count({ where: { id: storeId, status: "connected", accessTokenEncrypted: { not: null } } }),
    prisma.metaAccount.count({ where: { storeId, ...ACTIVE_META } }),
    prisma.supplierConnection.findUnique({
      where: { organizationId_supplier: { organizationId: store.organizationId, supplier: "cj" } },
      select: { connectedAt: true },
    }),
    prisma.product.count({ where: { storeId } }),
    prisma.order.count({ where: { storeId, placedAt: { gte: since7 } } }),
    prisma.dailyFinancialMetric.count({ where: { storeId, date: { gte: since7 } } }),
    prisma.metaSpendDaily.findMany({ where: { storeId, date: { gte: since7 } }, distinct: ["date"], select: { date: true } }),
    prisma.customer.count({ where: { storeId } }),
    prisma.researchWatchlist.count({ where: { storeId } }),
    prisma.creativeIdea.count({ where: { storeId, createdAt: { gte: since30 } } }),
    prisma.auditLog.count({ where: { storeId, createdAt: { gte: since7 } } }),
    prisma.auditLog.count({ where: { storeId, action: "agent.chat", createdAt: { gte: since7 } } }),
    prisma.approvalAction.count({ where: { storeId, status: "pending" } }),
    prisma.fulfillmentException.count({ where: { isResolved: false, supplierOrder: { storeId } } }),
    prisma.auditLog.findFirst({
      where: { storeId, action: "nightly.completed" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, metadata: true },
    }),
    prisma.auditLog.count({
      where: {
        storeId,
        action: "anomaly.detected",
        createdAt: { gte: new Date(now.getTime() - 24 * 3_600_000) },
        metadata: { path: ["severity"], equals: "alert" },
      },
    }),
  ]);

  const [otherSpendDays, storeCap, supportTickets30d, reviews, competitors] = await Promise.all([
    prisma.adSpendDaily.findMany({ where: { storeId, date: { gte: since7 } }, distinct: ["date"], select: { date: true } }),
    prisma.store.findUnique({ where: { id: storeId }, select: { dailyAdSpendCap: true } }),
    prisma.supportTicket.count({ where: { storeId, channel: { not: "test" }, createdAt: { gte: since30 } } }),
    prisma.customerReview.count({ where: { storeId } }),
    prisma.competitor.count({ where: { storeId } }),
  ]);

  const aiConfigured = !!process.env.ANTHROPIC_API_KEY;
  const runMeta = (lastNightly?.metadata ?? {}) as { storeOk?: unknown; jobFailed?: unknown };
  const nightly = nightlyState(
    lastNightly ? { at: lastNightly.createdAt, ok: runMeta.storeOk === true && runMeta.jobFailed === false } : null,
    now
  );

  const modules = brainModules({
    shopifyConnected: shopifyConnected > 0,
    metaConnected: metaAccounts > 0,
    cjConnected: !!cj?.connectedAt,
    aiConfigured,
    products,
    orders7d,
    metricDays7d,
    metaSpendDays7d: spendDays.length,
    customers,
    watchlist,
    ideas30d,
    auditEvents7d,
    otherSpendDays7d: otherSpendDays.length,
    spendCapSet: !!storeCap?.dailyAdSpendCap,
    supportTickets30d,
    reviews,
    competitors,
  });
  const liveCount = modules.filter((m) => m.state === "live").length;
  const stateOf = new Map(modules.map((m) => [m.label, m]));

  const connections = [
    { label: "Shopify", ok: shopifyConnected > 0 },
    { label: "Meta Ads", ok: metaAccounts > 0 },
    { label: "CJ Dropshipping", ok: !!cj?.connectedAt },
    { label: "IA (Claude)", ok: aiConfigured },
  ];

  const nightlyLine =
    nightly.state === "never"
      ? "Aún no hay corridas registradas"
      : nightly.state === "stale"
        ? `Sin correr hace ${nightly.hoursAgo} h — revisa el cron`
        : `Corrió hace ${nightly.hoursAgo} h · ${nightly.state === "ok" ? "sin fallas" : "con fallas"}`;

  const brainAgents: { name: string; line: string; ok: boolean; icon: LucideIcon; href: string }[] = [
    {
      name: "Command Agent · Agente IA",
      line: aiConfigured ? `${agentChats7d} consultas esta semana` : "Falta la clave de IA",
      ok: aiConfigured,
      icon: Terminal,
      href: "/dashboard/agents",
    },
    { name: "Task Manager · trabajo nocturno", line: nightlyLine, ok: nightly.state === "ok", icon: ListTodo, href: "/dashboard/actividad" },
    {
      name: "Approval Agent",
      line: pendingApprovals === 0 ? "Nada esperando tu firma" : `${pendingApprovals} decisiones esperando tu firma`,
      ok: pendingApprovals === 0,
      icon: ShieldCheck,
      href: "/dashboard/approvals",
    },
    {
      name: "Alert Inbox",
      line:
        openExceptions === 0 && alerts24h === 0
          ? "Sin alertas ni incidencias"
          : [alerts24h > 0 ? `${alerts24h} alertas hoy` : null, openExceptions > 0 ? `${openExceptions} incidencias abiertas` : null]
              .filter(Boolean)
              .join(" · "),
      ok: openExceptions === 0 && alerts24h === 0,
      icon: Bell,
      href: alerts24h > 0 ? "/dashboard/actividad" : "/dashboard/exceptions",
    },
  ];

  const q = `?store=${storeId}`;
  const cx = 300;
  const cy = 300;
  const r = 215;
  const nodes = modules.map((m, i) => {
    const a = (i / modules.length) * Math.PI * 2 - Math.PI / 2;
    return { ...m, x: Math.round((cx + r * Math.cos(a)) * 10) / 10, y: Math.round((cy + r * Math.sin(a)) * 10) / 10 };
  });

  return (
    <div className="flex flex-col gap-6">
      <LiveTicker storeId={storeId} />

      <PageHeader
        eyebrow={`Orquestador · 03 · ${store.name}`}
        title="El Cerebro · Centro de mando"
        subtitle="Cada tarea empieza aquí. Qué está conectado, qué corrió anoche, qué espera tu firma y qué falta."
        action={
          <span className="rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-medium text-white">
            {liveCount} de 12 módulos en vivo
          </span>
        }
      />

      <section className="flex flex-wrap gap-2">
        {connections.map((c) => (
          <Link
            key={c.label}
            href={`/dashboard/integrations${q}`}
            className="flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-700 hover:border-neutral-300"
          >
            <span className={`h-2 w-2 rounded-full ${c.ok ? "bg-lime-400" : "bg-amber-400"}`} />
            {c.label}
            <span className="text-neutral-400">{c.ok ? "conectado" : "sin conectar"}</span>
          </Link>
        ))}
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {brainAgents.map((a) => {
          const Icon = a.icon;
          return (
            <Link key={a.name} href={`${a.href}${q}`} className="rounded-2xl border border-neutral-200 bg-white p-4 hover:border-neutral-300">
              <div className="flex items-center justify-between">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-neutral-900 text-lime-300">
                  <Icon size={15} />
                </span>
                <span className={`h-2 w-2 rounded-full ${a.ok ? "bg-lime-400" : "bg-amber-400"}`} />
              </div>
              <p className="mt-3 text-sm font-semibold text-neutral-900">{a.name}</p>
              <p className="mt-1 text-xs text-neutral-500">{a.line}</p>
            </Link>
          );
        })}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="rounded-2xl border border-neutral-200 bg-white p-5">
          <header className="mb-2 flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Red de agentes · 12 módulos</p>
            <span className="flex items-center gap-3 text-[10px] text-neutral-500">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-lime-300" />en vivo</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-300" />falta configurar</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-neutral-200" />aún no existe</span>
            </span>
          </header>
          <svg viewBox="0 0 600 600" className="mx-auto w-full max-w-[520px]" role="img" aria-label="Grafo del orquestador con los 12 módulos y su estado real">
            {nodes.map((n) => (
              <line key={`l-${n.label}`} x1={cx} y1={cy} x2={n.x} y2={n.y} stroke="#a3a3a3" strokeOpacity={0.5} strokeWidth={1.2} strokeDasharray={n.state === "live" ? undefined : "4 4"} />
            ))}
            <circle cx={cx} cy={cy} r={62} fill="#0a0a0a" />
            <circle cx={cx} cy={cy} r={70} fill="none" stroke="#bef264" strokeWidth={2} />
            <text x={cx} y={cy - 4} textAnchor="middle" fill="#bef264" fontSize={15} fontWeight={600}>Jev</text>
            <text x={cx} y={cy + 15} textAnchor="middle" fill="#a3a3a3" fontSize={10}>Orquestador</text>
            {nodes.map((n) => (
              <g key={n.label}>
                <circle cx={n.x} cy={n.y} r={22} fill={NODE_FILL[n.state]} stroke="#171717" strokeWidth={1} />
                <text x={n.x} y={n.y + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="#171717">{n.agents}</text>
                <text x={n.x} y={n.y + 38} textAnchor="middle" fontSize={11} fill="#a3a3a3">{n.label}</text>
              </g>
            ))}
          </svg>
          <ul className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {modules.map((m) => (
              <li key={m.label} className="flex items-start gap-2 text-xs">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: NODE_FILL[m.state] }} />
                <span>
                  {m.href ? (
                    <Link href={`${m.href}${q}`} className="font-medium text-neutral-800 hover:underline">{m.label}</Link>
                  ) : (
                    <span className="font-medium text-neutral-800">{m.label}</span>
                  )}
                  <span className="text-neutral-500"> · {m.reason}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-neutral-200 bg-white">
          <header className="flex items-center justify-between border-b border-neutral-100 px-5 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">El proceso diario · de punta a punta</p>
            <span className="text-[11px] text-neutral-400">2 pasos requieren tu firma</span>
          </header>
          <ol className="divide-y divide-neutral-100">
            {PROCESS.map((step, i) => {
              const mod = stateOf.get(step.module);
              const state: ModuleState = mod ? mod.state : "live";
              const reason = mod
                ? mod.reason
                : pendingApprovals === 0
                  ? "Nada esperando"
                  : `${pendingApprovals} esperando tu firma`;
              return (
                <li key={step.module + step.time} className="flex items-start gap-3 px-5 py-3">
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                      step.human ? "bg-lime-300 text-neutral-950" : "bg-neutral-900 text-white"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-neutral-900">{step.module}</p>
                      <span className="font-mono text-[10px] text-neutral-400">{step.time}</span>
                      {step.human && <span className="rounded-full bg-lime-100 px-2 py-0.5 text-[10px] font-semibold text-lime-800">tú decides</span>}
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATE_TONE[state]}`}>{STATE_ES[state]}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-600">{step.action}</p>
                    <p className="mt-1 text-[11px] text-neutral-400">→ {reason}</p>
                  </div>
                  <Link href={`${step.href}${q}`} className="mt-0.5 shrink-0 rounded-full p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900" aria-label={`Abrir ${step.module}`}>
                    <ArrowRight size={14} />
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
