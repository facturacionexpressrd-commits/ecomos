import { redirect } from "next/navigation";
import { readNightly } from "@/lib/jobs/nightly-status";
import { getT } from "@/lib/i18n/server";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { ACTIVE_META } from "@/lib/meta/status";
import { PageHeader } from "@/components/dashboard/ui/PageHeader";
import { LiveTicker } from "@/components/orchestrator/LiveTicker";
import { moduleName } from "@/lib/i18n/module-name";
import { brainModules, nightlyState, type ModuleState } from "@/lib/brain";
import { Terminal, ListTodo, ShieldCheck, Bell, ArrowRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { MessageKey } from "@/lib/i18n";

// El Cerebro (módulo 03): estado REAL del sistema para esta tienda — conexiones, trabajo nocturno,
// decisiones pendientes, incidencias y qué módulos tienen datos. Las reglas viven en src/lib/brain.ts.

const NODE_FILL: Record<ModuleState, string> = { live: "#bef264", setup: "#fcd34d", soon: "#e5e5e5" };
const STATE_TONE: Record<ModuleState, string> = {
  live: "bg-lime-100 text-lime-800",
  setup: "bg-amber-50 text-amber-700",
  soon: "bg-neutral-100 text-neutral-600",
};

type Step = { time: string; module: string; action: MessageKey; href: string; human?: boolean };

// El proceso diario del sistema ReStructure, paso a paso; cada paso toma su estado del módulo real.
const PROCESS: Step[] = [
  { time: "05:30", module: "Investigación", action: "brainp.step1", href: "/dashboard/research" },
  { time: "05:50", module: "Producto y Oferta", action: "brainp.step2", href: "/dashboard/products" },
  { time: "06:10", module: "Estudio Creativo", action: "brainp.step3", href: "/dashboard/estudio-creativo" },
  { time: "06:40", module: "Aprobaciones", action: "brainp.step4", href: "/dashboard/approvals", human: true },
  { time: "06:45", module: "Marketing", action: "brainp.step5", href: "/dashboard/meta/campaigns" },
  { time: "allDay", module: "Operaciones", action: "brainp.step6", href: "/dashboard/operations" },
  { time: "allDay", module: "Inteligencia", action: "brainp.step7", href: "/dashboard/actividad" },
  { time: "07:00", module: "Finanzas", action: "brainp.step8", href: "/dashboard/finanzas", human: true },
];

export default async function BrainPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const { store: requestedStoreId } = await searchParams;

  const t = await getT();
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
        {t("brainp.noAccess")}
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

  const [otherSpendDays, supportTickets30d, reviews, competitors, vendors] = await Promise.all([
    prisma.adSpendDaily.findMany({ where: { storeId, date: { gte: since7 } }, distinct: ["date"], select: { date: true } }),
    prisma.supportTicket.count({ where: { storeId, channel: { not: "test" }, createdAt: { gte: since30 } } }),
    prisma.customerReview.count({ where: { storeId } }),
    prisma.competitor.count({ where: { storeId } }),
    prisma.vendor.count({ where: { storeId, archivedAt: null } }),
  ]);

  const aiConfigured = !!process.env.ANTHROPIC_API_KEY;
  const nightly = nightlyState(
    lastNightly ? { at: lastNightly.createdAt, ok: readNightly(lastNightly.metadata).ok } : null,
    now
  );

  const modules = brainModules({
    shopifyConnected: shopifyConnected > 0,
    metaConnected: metaAccounts > 0,
    cjConnected: !!cj?.connectedAt,
    vendors,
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
    supportTickets30d,
    reviews,
    competitors,
  }, t);
  const liveCount = modules.filter((m) => m.state === "live").length;
  const stateOf = new Map(modules.map((m) => [m.label, m]));

  const connections = [
    { label: "Shopify", ok: shopifyConnected > 0 },
    { label: "Meta Ads", ok: metaAccounts > 0 },
    { label: "CJ Dropshipping", ok: !!cj?.connectedAt },
    { label: t("brainp.ai"), ok: aiConfigured },
  ];

  const nightlyLine =
    nightly.state === "never"
      ? t("brainp.noRuns")
      : nightly.state === "stale"
        ? t("brainp.stale", { hours: nightly.hoursAgo ?? 0 })
        : `${t("brainp.ran", { hours: nightly.hoursAgo ?? 0 })} · ${nightly.state === "ok" ? t("brainp.ok") : t("brainp.failed")}`;

  const brainAgents: { name: string; line: string; ok: boolean; icon: LucideIcon; href: string }[] = [
    {
      name: t("brainp.command"),
      line: aiConfigured ? t("brainp.chats", { count: agentChats7d }) : t("brainp.noKey"),
      ok: aiConfigured,
      icon: Terminal,
      href: "/dashboard/agents",
    },
    { name: t("brainp.task"), line: nightlyLine, ok: nightly.state === "ok", icon: ListTodo, href: "/dashboard/actividad" },
    {
      name: "Approval Agent",
      line: pendingApprovals === 0 ? t("brainp.nothing") : t("brainp.waiting", { count: pendingApprovals }),
      ok: pendingApprovals === 0,
      icon: ShieldCheck,
      href: "/dashboard/approvals",
    },
    {
      name: "Alert Inbox",
      line:
        openExceptions === 0 && alerts24h === 0
          ? t("brainp.noAlerts")
          : [alerts24h > 0 ? t("brainp.alerts", { count: alerts24h }) : null, openExceptions > 0 ? t("brainp.open", { count: openExceptions }) : null]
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
        eyebrow={t("brainp.eyebrow", { store: store.name })}
        title={t("brainp.title")}
        subtitle={t("brainp.subtitle")}
        action={
          <span className="rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-medium text-white">
            {t("brainp.liveCount", { count: liveCount })}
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
            <span className="text-neutral-400">{c.ok ? t("brainp.on") : t("brainp.off")}</span>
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
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{t("brainp.network")}</p>
            <span className="flex items-center gap-3 text-[10px] text-neutral-500">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-lime-300" />{t("state.live")}</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-300" />{t("state.setup")}</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-neutral-200" />{t("state.soon")}</span>
            </span>
          </header>
          <svg viewBox="0 0 600 600" className="mx-auto w-full max-w-[520px]" role="img" aria-label={t("brainp.graph")}>
            {nodes.map((n) => (
              <line key={`l-${n.label}`} x1={cx} y1={cy} x2={n.x} y2={n.y} stroke="#a3a3a3" strokeOpacity={0.5} strokeWidth={1.2} strokeDasharray={n.state === "live" ? undefined : "4 4"} />
            ))}
            <circle cx={cx} cy={cy} r={62} fill="#0a0a0a" />
            <circle cx={cx} cy={cy} r={70} fill="none" stroke="#bef264" strokeWidth={2} />
            <text x={cx} y={cy - 4} textAnchor="middle" fill="#bef264" fontSize={15} fontWeight={600}>Jev</text>
            <text x={cx} y={cy + 15} textAnchor="middle" fill="#a3a3a3" fontSize={10}>{t("brainp.orchestrator")}</text>
            {nodes.map((n) => (
              <g key={n.label}>
                <circle cx={n.x} cy={n.y} r={22} fill={NODE_FILL[n.state]} stroke="#171717" strokeWidth={1} />
                <text x={n.x} y={n.y + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="#171717">{n.agents}</text>
                <text x={n.x} y={n.y + 38} textAnchor="middle" fontSize={11} fill="#a3a3a3">{moduleName(t, n.label)}</text>
              </g>
            ))}
          </svg>
          <ul className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {modules.map((m) => (
              <li key={m.label} className="flex items-start gap-2 text-xs">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: NODE_FILL[m.state] }} />
                <span>
                  {m.href ? (
                    <Link href={`${m.href}${q}`} className="font-medium text-neutral-800 hover:underline">{moduleName(t, m.label)}</Link>
                  ) : (
                    <span className="font-medium text-neutral-800">{moduleName(t, m.label)}</span>
                  )}
                  <span className="text-neutral-500"> · {m.reason}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-neutral-200 bg-white">
          <header className="flex items-center justify-between border-b border-neutral-100 px-5 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{t("brainp.process")}</p>
            <span className="text-[11px] text-neutral-400">{t("brainp.twoSteps")}</span>
          </header>
          <ol className="divide-y divide-neutral-100">
            {PROCESS.map((step, i) => {
              const mod = stateOf.get(step.module);
              const state: ModuleState = mod ? mod.state : "live";
              const reason = mod
                ? mod.reason
                : pendingApprovals === 0
                  ? t("brainp.none")
                  : t("brainp.waiting", { count: pendingApprovals });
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
                      <p className="text-sm font-semibold text-neutral-900">{moduleName(t, step.module)}</p>
                      <span className="font-mono text-[10px] text-neutral-400">{step.time === "allDay" ? t("brainp.allDay") : step.time}</span>
                      {step.human && <span className="rounded-full bg-lime-100 px-2 py-0.5 text-[10px] font-semibold text-lime-800">{t("brainp.youDecide")}</span>}
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATE_TONE[state]}`}>{t(`state.${state}`)}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-600">{t(step.action)}</p>
                    <p className="mt-1 text-[11px] text-neutral-400">→ {reason}</p>
                  </div>
                  <Link href={`${step.href}${q}`} className="mt-0.5 shrink-0 rounded-full p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900" aria-label={t("brainp.open_", { name: moduleName(t, step.module) })}>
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
