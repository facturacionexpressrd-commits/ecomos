import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import ConnectStoreForm from "@/components/dashboard/ConnectStoreForm";
import { PageHeader, StatusPill } from "@/components/dashboard/ui/PageHeader";
import { SetupChecklist } from "@/components/dashboard/SetupChecklist";
import { setupSteps } from "@/lib/setup";
import { billingEnabled, hasAccess } from "@/lib/billing";
import { ACTIVE_META } from "@/lib/meta/status";
import { ModuleHub } from "@/components/orchestrator/ModuleHub";
import { DailyPnL, type BestSeller, type PnLLine } from "@/components/orchestrator/DailyPnL";
import { NextActions, type NextAction } from "@/components/orchestrator/NextActions";
import { AgentTerminal, type AgentRunLine } from "@/components/orchestrator/AgentTerminal";
import { getT, getLocale } from "@/lib/i18n/server";
import { describeActivity } from "@/lib/activity";
import { buildPeriodPnl } from "@/lib/finance/period-pnl";
import { loadAdSpend } from "@/lib/finance/load-ad-spend";

const toNum = (d: { toNumber: () => number } | null | undefined) => (d ? d.toNumber() : 0);

export default async function OrchestratorPage({
  searchParams,
}: {
  searchParams: Promise<{ store?: string }>;
}) {
  const { store: requestedStoreId } = await searchParams;
  const t = await getT();
  const locale = (await getLocale()) === "en" ? "en-US" : "es-DO";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const account = await prisma.user.findUnique({ where: { id: user.id }, select: { id: true } });
  if (!account) redirect("/onboarding");

  const grants = await loadStoreAccessGrants(user.id);
  if (grants.length === 0) {
    return (
      <div className="mx-auto mt-6 flex max-w-md flex-col gap-5 text-center">
        <p className="text-3xl font-semibold tracking-tight text-neutral-900">
          {t("overview.empty.title")}
        </p>
        <p className="text-sm text-neutral-600">{t("overview.empty.body")}</p>
        <div className="rounded-xl border border-neutral-200 bg-white p-5 text-left">
          <ConnectStoreForm />
        </div>
        <p className="text-xs text-neutral-400">{t("overview.empty.invitation")}</p>
      </div>
    );
  }

  const storeId =
    requestedStoreId && grants.some((g) => g.storeId === requestedStoreId)
      ? requestedStoreId
      : grants[0].storeId;
  if (!hasCapability(grants, storeId, CAPABILITIES.storeRead)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
        {t("common.noAccessStore")}
      </div>
    );
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Ventana de 7 días contando hoy, igual que /dashboard/finanzas.
  const since7 = new Date(today);
  since7.setDate(since7.getDate() - 6);

  const [
    store,
    latestMetrics,
    recentMetrics,
    spendRows,
    topLineItems,
    latestOrder,
    productCount,
    variantCount,
    variantsMissingCost,
    metaAccount,
    pendingApprovals,
    pendingCount,
    activity,
  ] = await Promise.all([
    prisma.store.findUniqueOrThrow({
      where: { id: storeId },
      include: { organization: { select: { subscriptionStatus: true } } },
    }),
    prisma.dailyFinancialMetric.findFirst({
      where: { storeId },
      orderBy: { date: "desc" },
    }),
    prisma.dailyFinancialMetric.findMany({
      where: { storeId, date: { gte: since7 } },
      orderBy: { date: "asc" },
    }),
    loadAdSpend(storeId, { gte: since7 }),
    prisma.orderLineItem.findMany({
      where: { storeId, order: { placedAt: { gte: since7 } } },
      select: {
        quantity: true,
        netAmount: true,
        variant: { select: { product: { select: { id: true, title: true } } } },
      },
    }),
    prisma.order.findFirst({ where: { storeId }, select: { currency: true } }),
    prisma.product.count({ where: { storeId } }),
    prisma.productVariant.count({ where: { storeId } }),
    prisma.productVariant.count({ where: { storeId, cost: null } }),
    prisma.metaAccount.findFirst({ where: { storeId, ...ACTIVE_META }, select: { id: true } }),
    prisma.approvalAction.findMany({
      where: { storeId, status: "pending" },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: { id: true, title: true, executiveExplanation: true },
    }),
    prisma.approvalAction.count({ where: { storeId, status: "pending" } }),
    prisma.auditLog.findMany({
      where: { storeId },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { action: true, metadata: true, userId: true, createdAt: true },
    }),
  ]);

  const steps = setupSteps({
    storeId,
    productCount,
    variantCount,
    variantsMissingCost,
    metaConnected: !!metaAccount,
    billingEnabled: billingEnabled(),
    subscribed: hasAccess(store.organization.subscriptionStatus),
  });

  const currency = latestOrder?.currency ?? "USD";

  // P&L de 7 días: ingresos, costos y pauta sobre la MISMA ventana. Antes se restaban 7 días de
  // pauta a un solo día de ingresos y la utilidad salía subestimada.
  const pnl = buildPeriodPnl(
    recentMetrics.map((m) => ({
      date: m.date,
      grossRevenue: toNum(m.grossRevenue),
      refunds: toNum(m.refunds),
      fees: toNum(m.fees),
      cogs: toNum(m.cogs),
    })),
    spendRows.map((r) => ({ date: r.date, spend: toNum(r.spend) }))
  );
  const revenue = pnl.revenue;
  const refundsCost = pnl.refunds;
  const feesCost = pnl.fees;
  const cogsCost = pnl.cogs;
  const adSpend = pnl.adSpend;
  const netProfit = pnl.netProfit;

  const costs: PnLLine[] = [
    { label: t("home.cost.cogs"), value: cogsCost, tone: "cost" },
    { label: t("home.cost.ads"), value: adSpend, tone: "cost" },
    { label: t("home.cost.fees"), value: feesCost, tone: "cost" },
    { label: t("home.cost.refunds"), value: refundsCost, tone: "cost" },
  ];

  // Aggregate best-sellers by product in app code. Prisma can't groupBy across a nested relation
  // and the per-store volume is small enough that a fetch-and-reduce is simpler than raw SQL.
  const sellersByProduct = new Map<string, { title: string; orders: number; revenue: number }>();
  for (const li of topLineItems) {
    const p = li.variant?.product;
    if (!p) continue;
    const cur = sellersByProduct.get(p.id) ?? { title: p.title, orders: 0, revenue: 0 };
    cur.orders += li.quantity;
    cur.revenue += toNum(li.netAmount);
    sellersByProduct.set(p.id, cur);
  }
  const bestSellers: BestSeller[] = Array.from(sellersByProduct.values())
    .sort((a, b) => b.orders - a.orders)
    .slice(0, 4);

  const nextActions: NextAction[] = pendingApprovals.map((a, i) => ({
    id: a.id,
    rank: i + 1,
    title: a.title,
    rationale: a.executiveExplanation,
  }));

  const fmtWhen = new Intl.DateTimeFormat(locale, {
    timeZone: "America/Santo_Domingo",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const agentLines: AgentRunLine[] = activity.map((row) => {
    const line = describeActivity(row, t);
    return {
      agent: line.agent,
      tone: line.status === "error" ? "red" : "lime",
      action: line.text,
      detail: fmtWhen.format(row.createdAt),
    };
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={store.name}
        title={t("home.title")}
        subtitle={t("home.subtitle")}
        action={
          <div className="flex items-center gap-3">
            <StatusPill status={store.status} />
          </div>
        }
      />

      <SetupChecklist steps={steps} />

      <ModuleHub />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-6">
          <NextActions actions={nextActions} total={pendingCount} storeId={storeId} />
          <AgentTerminal lines={agentLines} />
        </div>
        <DailyPnL
          storeName={store.name}
          date={latestMetrics?.date ?? new Date()}
          periodLabel={t("home.period")}
          revenue={revenue}
          costs={costs}
          netProfit={netProfit}
          bestSellers={bestSellers}
          currency={currency}
        />
      </div>
    </div>
  );
}
