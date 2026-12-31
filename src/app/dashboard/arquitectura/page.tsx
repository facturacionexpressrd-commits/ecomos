import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { ACTIVE_META } from "@/lib/meta/status";
import { agentStatus, PARTIAL_NOTES, type AgentName, type AgentStatus, type Need, type Signals } from "@/lib/architecture";
import { PageHeader } from "@/components/dashboard/ui/PageHeader";
import { CASH_AUDIT_ACTION } from "@/lib/finance/cash-flow";
import { calendarDay } from "@/lib/day";
import { getT } from "@/lib/i18n/server";
import type { MessageKey, T } from "@/lib/i18n";
import {
  Terminal,
  Telescope,
  SearchCheck,
  Package,
  Truck,
  Clapperboard,
  Megaphone,
  ShoppingCart,
  Users,
  Headphones,
  Wallet,
  ShieldCheck,
  AlertTriangle,
  type LucideIcon,
} from "lucide-react";

// Mapa de agentes. El estado de cada uno sale de las conexiones reales de la tienda (ver
// `lib/architecture.ts`), no de una etiqueta fija.

type Agent = { name: AgentName; integrations: string[] };
type Module = {
  n: string;
  title: string;
  icon: LucideIcon;
  tone: string;
  agents: Agent[];
};

const STATUS_META: Record<AgentStatus["status"], { label: MessageKey; className: string }> = {
  live: { label: "arch.st.live", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  connect: { label: "arch.st.connect", className: "bg-amber-50 text-amber-700 border-amber-200" },
  partial: { label: "arch.st.partial", className: "bg-sky-50 text-sky-700 border-sky-200" },
  missing: { label: "arch.st.missing", className: "bg-red-50 text-red-700 border-red-200" },
  soon: { label: "arch.st.soon", className: "bg-neutral-100 text-neutral-600 border-neutral-200" },
};

const NEED_LABEL: Record<Need, MessageKey> = {
  shopify: "arch.need.shopify",
  meta: "arch.need.meta",
  cj: "arch.need.cj",
  claude: "arch.need.claude",
  alertWebhook: "arch.need.alertWebhook",
  supportChannel: "arch.need.supportChannel",
  nightly: "arch.need.nightly",
  supplierHistory: "arch.need.supplierHistory",
  cashBalance: "arch.need.cashBalance",
};

const COMMAND: Module = {
  n: "03",
  title: "The Brain · Command Center",
  icon: Terminal,
  tone: "bg-neutral-900 text-lime-300",
  agents: [
    { name: "Command Agent", integrations: ["Claude", "pg-boss"] },
    { name: "Task Manager Agent", integrations: ["Claude", "pg-boss"] },
    { name: "Approval Agent", integrations: ["Claude", "Slack"] },
    { name: "Alert Inbox", integrations: ["Slack", "Resend"] },
  ],
};

const INTELLIGENCE: Module = {
  n: "01",
  title: "Intelligence",
  icon: Telescope,
  tone: "bg-sky-100 text-sky-700",
  agents: [
    { name: "BA Agent", integrations: ["Claude", "Postgres"] },
    { name: "Attribution Agent", integrations: ["Meta Ads", "Shopify"] },
    { name: "Forecast Agent", integrations: ["Claude"] },
    { name: "Anomaly Agent", integrations: ["Claude", "Sentry"] },
    { name: "Demand Agent", integrations: ["Shopify", "Postgres"] },
    { name: "P3 Agent", integrations: ["Claude"] },
  ],
};

const MARKET_RESEARCH: Module = {
  n: "02",
  title: "Market Research",
  icon: SearchCheck,
  tone: "bg-sky-100 text-sky-700",
  agents: [
    { name: "Trend Agent", integrations: ["Claude", "Web"] },
    { name: "Competitor Agent", integrations: ["Claude", "Web", "Meta Ad Library"] },
  ],
};

const PRODUCT_OFFER: Module = {
  n: "04",
  title: "Product & Offer",
  icon: Package,
  tone: "bg-sky-100 text-sky-700",
  agents: [
    { name: "P&L Agent", integrations: ["Shopify", "Postgres"] },
    { name: "Pricing Agent", integrations: ["Claude", "Shopify"] },
    { name: "Positioning Agent", integrations: ["Claude"] },
    { name: "Offer Builder Agent", integrations: ["Shopify", "Postgres"] },
  ],
};

const SUPPLY: Module = {
  n: "05",
  title: "Supply Chain",
  icon: Truck,
  tone: "bg-violet-100 text-violet-700",
  agents: [
    { name: "Supplier Finder", integrations: ["CJ", "AliExpress"] },
    { name: "Supplier Scoring", integrations: ["Postgres"] },
    { name: "QC Agent", integrations: ["Shopify", "Postgres"] },
    { name: "Negotiation Agent", integrations: ["Postgres"] },
    { name: "Inventory Agent", integrations: ["Shopify", "CJ"] },
  ],
};

const CREATIVE: Module = {
  n: "06",
  title: "Creative Studio",
  icon: Clapperboard,
  tone: "bg-amber-100 text-amber-700",
  agents: [
    { name: "Creative Strategist", integrations: ["Claude"] },
    { name: "Hook Agent", integrations: ["Claude"] },
    { name: "UGC Agent", integrations: ["Claude"] },
    { name: "Ad Creative Agent", integrations: ["Claude", "Shopify"] },
  ],
};

const MARKETING: Module = {
  n: "07",
  title: "Marketing",
  icon: Megaphone,
  tone: "bg-amber-100 text-amber-700",
  agents: [
    { name: "Meta Ads Agent", integrations: ["Meta Marketing"] },
    { name: "TikTok Ads Agent", integrations: ["TikTok Ads"] },
    { name: "Google Ads Agent", integrations: ["Google Ads"] },
    { name: "Social Agent", integrations: ["Claude"] },
    { name: "Email Agent", integrations: ["Claude", "Resend"] },
    { name: "SEO Agent", integrations: ["Shopify", "Postgres"] },
  ],
};

const COMMERCE: Module = {
  n: "08",
  title: "Commerce / CRO",
  icon: ShoppingCart,
  tone: "bg-amber-100 text-amber-700",
  agents: [
    { name: "Store Agent", integrations: ["Shopify"] },
    { name: "CRO Agent", integrations: ["Shopify", "Postgres"] },
    { name: "UX Agent", integrations: ["Shopify", "Postgres"] },
    { name: "A/B Testing Agent", integrations: ["Shopify", "PostHog"] },
  ],
};

const CUSTOMER: Module = {
  n: "09",
  title: "Customer",
  icon: Users,
  tone: "bg-pink-100 text-pink-700",
  agents: [
    { name: "Support Agent", integrations: ["Claude", "Gorgias"] },
    { name: "Review Agent", integrations: ["Shopify", "Judge.me"] },
    { name: "Retention Agent", integrations: ["Shopify", "Postgres"] },
  ],
};

const OPERATIONS: Module = {
  n: "10",
  title: "Operations",
  icon: Headphones,
  tone: "bg-violet-100 text-violet-700",
  agents: [
    { name: "Order Agent", integrations: ["Shopify", "Stripe"] },
    { name: "Fulfillment Agent", integrations: ["CJ", "Shopify"] },
    { name: "Tracking Agent", integrations: ["17track", "Shopify"] },
    { name: "Returns Agent", integrations: ["Shopify", "Postgres"] },
  ],
};

const FINANCE: Module = {
  n: "11",
  title: "Finance",
  icon: Wallet,
  tone: "bg-emerald-100 text-emerald-700",
  agents: [
    { name: "Finance Agent", integrations: ["Stripe", "Shopify"] },
    { name: "P&L Agent", integrations: ["Postgres"] },
    { name: "Cash Flow Agent", integrations: ["Shopify", "Postgres"] },
    { name: "Kreipt Agent", integrations: ["Claude"] },
  ],
};

const RISK: Module = {
  n: "12",
  title: "Risk & Compliance",
  icon: ShieldCheck,
  tone: "bg-neutral-200 text-neutral-700",
  agents: [
    { name: "Fraud Agent", integrations: ["Stripe Radar"] },
    { name: "Chargeback Agent", integrations: ["Stripe"] },
    { name: "Compliance Agent", integrations: ["Claude"] },
    { name: "Spend Guard Agent", integrations: ["Meta Ads", "Postgres"] },
  ],
};

const ROWS: { label: MessageKey; modules: Module[] }[] = [
  { label: "arch.row.command" as const, modules: [COMMAND] },
  { label: "arch.row.intel" as const, modules: [INTELLIGENCE, MARKET_RESEARCH, PRODUCT_OFFER, SUPPLY] },
  { label: "arch.row.mkt" as const, modules: [CREATIVE, MARKETING, COMMERCE, CUSTOMER] },
  { label: "arch.row.ops" as const, modules: [OPERATIONS, FINANCE, RISK] },
];

/** Qué está conectado de verdad. Los secretos no se leen: solo si existen. */
async function loadSignals(storeId: string): Promise<Signals> {
  const store = await prisma.store.findUniqueOrThrow({
    where: { id: storeId },
    select: { organizationId: true, status: true },
  });
  const since = new Date();
  since.setUTCHours(since.getUTCHours() - 26);
  const [withToken, meta, cj, whatsapp, nightly, supplierHistory, cash] = await Promise.all([
    prisma.store.count({ where: { id: storeId, accessTokenEncrypted: { not: null } } }),
    prisma.metaAccount.count({ where: { storeId, ...ACTIVE_META } }),
    prisma.supplierConnection.count({ where: { organizationId: store.organizationId, supplier: "cj" } }),
    prisma.whatsAppChannel.count({ where: { storeId } }),
    prisma.auditLog.count({ where: { storeId, action: "nightly.completed", createdAt: { gte: since } } }),
    prisma.purchaseOrder.count({ where: { storeId, status: { not: "cancelled" }, OR: [{ status: "received" }, { expectedAt: { lt: calendarDay(new Date()) } }] } }),
    prisma.auditLog.count({ where: { storeId, action: CASH_AUDIT_ACTION } }),
  ]);
  return {
    shopify: store.status === "connected" && withToken > 0,
    meta: meta > 0,
    cj: cj > 0,
    claude: !!process.env.ANTHROPIC_API_KEY,
    alertWebhook: !!process.env.ALERT_WEBHOOK_URL,
    supportChannel: whatsapp > 0 || (!!process.env.SUPPORT_INBOUND_DOMAIN && !!process.env.RESEND_WEBHOOK_SECRET),
    nightly: nightly > 0,
    supplierHistory: supplierHistory > 0,
    cashBalance: cash > 0,
  };
}

const INTERRUPTS = [
  "arch.int1",
  "arch.int2",
  "arch.int3",
  "arch.int4",
  "arch.int5",
  "arch.int6",
  "arch.int7",
  "arch.int8",
  "arch.int9",
  "arch.int10",
] as const;

function AgentCard({ a, t, signals }: { a: Agent; t: T; signals: Signals }) {
  const { status, needs } = agentStatus(a.name, signals);
  const s = STATUS_META[status];
  const note = status === "partial" ? PARTIAL_NOTES[a.name] : undefined;
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-neutral-100 bg-neutral-50 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[12px] font-medium text-neutral-900">{a.name}</p>
        <span className={`shrink-0 rounded-full border px-1.5 py-[1px] text-[9px] font-semibold uppercase tracking-wide ${s.className}`}>
          {t(s.label)}
        </span>
      </div>
      <div className="flex flex-wrap gap-1">
        {a.integrations.map((i) => (
          <span
            key={i}
            className="rounded-md bg-white px-1.5 py-0.5 text-[10px] text-neutral-600 ring-1 ring-inset ring-neutral-200"
          >
            {i}
          </span>
        ))}
      </div>
      {note && <p className="text-[10px] text-sky-700">{t(note)}</p>}
      {needs.length > 0 && (
        <p className="text-[10px] text-amber-700">
          {t("arch.needs", { what: needs.map((n) => t(NEED_LABEL[n])).join(", ") })}
        </p>
      )}
    </div>
  );
}

function ModuleCard({ m, t, signals }: { m: Module; t: T; signals: Signals }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4">
      <header className="flex items-center gap-2.5">
        <span className={`flex h-7 w-7 items-center justify-center rounded-md ${m.tone}`}>
          <m.icon size={13} strokeWidth={2} />
        </span>
        <div className="flex flex-col leading-tight">
          <span className="font-mono text-[10px] text-neutral-500">{m.n}</span>
          <span className="text-[13px] font-semibold text-neutral-900">{m.title}</span>
        </div>
      </header>
      <div className="grid grid-cols-1 gap-1.5">
        {m.agents.map((a) => (
          <AgentCard key={a.name} a={a} t={t} signals={signals} />
        ))}
      </div>
    </section>
  );
}

export default async function ArquitecturaPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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
  if (!hasCapability(grants, storeId, CAPABILITIES.storeRead)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
        {t("common.noAccessStore")}
      </div>
    );
  }

  const signals = await loadSignals(storeId);
  const agents = ROWS.flatMap((r) => r.modules).flatMap((m) => m.agents);
  const total = agents.length;
  const live = agents.filter((a) => agentStatus(a.name, signals).status === "live").length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={t("arch.eyebrow")}
        title={t("arch.title")}
        subtitle={t("arch.subtitle")}
        action={
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
              {t("arch.liveCount", { count: live })}
            </span>
            <span className="rounded-full bg-neutral-100 px-2.5 py-1 font-semibold text-neutral-700">
              {t("arch.total", { count: total })}
            </span>
          </div>
        }
      />

      {ROWS.map((row) => (
        <section key={row.label}>
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">
            {t(row.label)}
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {row.modules.map((m) => (
              <ModuleCard key={m.n} m={m} t={t} signals={signals} />
            ))}
          </div>
        </section>
      ))}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <article className="rounded-2xl border border-neutral-200 bg-white p-5">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">
            {t("arch.data")}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              { label: "Revenue & Profit", tag: "Postgres" },
              { label: "Ads & ROAS", tag: "Meta" },
              { label: "Store Conversion", tag: "Shopify" },
              { label: "Orders & Delivery", tag: "Shopify" },
              { label: "Agent Activity Log", tag: "pg-boss" },
            ].map((x) => (
              <div key={x.label} className="rounded-lg border border-neutral-100 bg-neutral-50 p-3">
                <p className="text-[11px] font-semibold text-neutral-900">{x.label}</p>
                <p className="mt-1 text-[10px] text-neutral-500">{x.tag}</p>
              </div>
            ))}
          </div>
          <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">
            Human handoff
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-neutral-900 bg-neutral-900 p-3 text-white">
              <p className="text-[11px] font-semibold">{t("arch.you")}</p>
              <p className="mt-1 text-[10px] text-neutral-400">{t("arch.spend")}</p>
            </div>
            <div className="rounded-lg border border-neutral-900 bg-neutral-900 p-3 text-white">
              <p className="text-[11px] font-semibold">{t("arch.scale")}</p>
              <p className="mt-1 text-[10px] text-neutral-400">{t("arch.sku")}</p>
            </div>
            <div className="rounded-lg border border-neutral-100 bg-neutral-50 p-3">
              <p className="text-[11px] font-semibold text-neutral-900">{t("arch.customers")}</p>
              <p className="mt-1 text-[10px] text-neutral-500">{t("arch.results")}</p>
            </div>
          </div>
        </article>

        <aside className="rounded-2xl border border-neutral-200 bg-white p-5">
          <div className="mb-3 flex items-center gap-2">
            <AlertTriangle size={14} className="text-amber-600" />
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">
              {t("arch.interrupts")}
            </p>
          </div>
          <ul className="flex flex-col gap-1.5">
            {INTERRUPTS.map((i) => (
              <li
                key={i}
                className="flex items-center gap-2 rounded-md border border-neutral-100 bg-neutral-50 px-2.5 py-1.5 text-[11px] text-neutral-700"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                {t(i)}
              </li>
            ))}
          </ul>
        </aside>
      </section>
    </div>
  );
}
