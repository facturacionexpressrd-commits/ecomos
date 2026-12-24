// Arma el brief de la mañana de UNA tienda con datos reales. Siempre filtra por storeId; el
// llamador ya verificó el acceso (página) o es el trabajo nocturno (servidor).

import { prisma } from "@/lib/db";
import { buildPeriodPnl } from "@/lib/finance/period-pnl";
import { loadAdSpend } from "@/lib/finance/load-ad-spend";
import { describeActivity } from "@/lib/activity";
import type { Brief } from "./summary";
import { makeT, type T } from "@/lib/i18n";
import { loadCroResults } from "@/lib/cro/load";
import { spendByChannel } from "@/lib/finance/ad-spend";
import type { VoiceInsightData } from "@/lib/voice/analyze";

const toNum = (d: { toNumber: () => number } | null | undefined) => (d ? d.toNumber() : 0);
const PRIORITY_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export async function buildBrief(storeId: string, now: Date, t: T = makeT("es")): Promise<Brief> {
  // "Ayer" en UTC, la misma convención que las filas diarias de DailyFinancialMetric.
  const todayStart = new Date(now);
  todayStart.setUTCHours(0, 0, 0, 0);
  const dayStart = new Date(todayStart);
  dayStart.setUTCDate(dayStart.getUTCDate() - 1);
  const weekStart = new Date(todayStart);
  weekStart.setUTCDate(weekStart.getUTCDate() - 7);
  const last24h = new Date(now);
  last24h.setUTCHours(last24h.getUTCHours() - 24);

  const [store, orders, lines, metrics, spend, pending, pendingCount, audit, openExceptions, latestOrder] = await Promise.all([
    prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { name: true } }),
    prisma.order.findMany({
      where: { storeId, placedAt: { gte: dayStart, lt: todayStart } },
      select: { currency: true },
    }),
    prisma.orderLineItem.findMany({
      where: { storeId, order: { placedAt: { gte: dayStart, lt: todayStart } } },
      select: { quantity: true, netAmount: true, variant: { select: { product: { select: { id: true, title: true } } } } },
    }),
    prisma.dailyFinancialMetric.findMany({
      where: { storeId, date: { gte: weekStart, lt: todayStart } },
      select: { date: true, grossRevenue: true, refunds: true, fees: true, cogs: true },
    }),
    loadAdSpend(storeId, { gte: weekStart, lt: todayStart }),
    prisma.approvalAction.findMany({
      where: { storeId, status: "pending" },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, title: true, description: true, priority: true, actionType: true },
    }),
    prisma.approvalAction.count({ where: { storeId, status: "pending" } }),
    prisma.auditLog.findMany({
      where: { storeId, createdAt: { gte: last24h } },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { action: true, metadata: true, userId: true },
    }),
    prisma.fulfillmentException.count({ where: { isResolved: false, supplierOrder: { storeId } } }),
    prisma.order.findFirst({ where: { storeId }, orderBy: { placedAt: "desc" }, select: { currency: true } }),
  ]);

  const [drafts, needsHuman, cro, voice] = await Promise.all([
    prisma.supportMessage.count({ where: { storeId, status: "draft" } }),
    prisma.supportMessage.count({ where: { storeId, status: "draft", ticket: { needsHuman: true } } }),
    loadCroResults(storeId, now, t),
    prisma.voiceInsight.findFirst({
      where: { storeId, createdAt: { gte: new Date(now.getTime() - 7 * 86_400_000) } },
      orderBy: { createdAt: "desc" },
      select: { data: true },
    }),
  ]);
  const serious = cro.filter((r) => r.findings.some((f) => f.severity === "alta"));
  const voiceData = voice?.data as VoiceInsightData | undefined;

  const currency = orders[0]?.currency ?? latestOrder?.currency ?? "USD";

  const sellers = new Map<string, { title: string; units: number; revenue: number }>();
  let revenue = 0;
  for (const l of lines) {
    const amount = toNum(l.netAmount);
    revenue += amount;
    const p = l.variant?.product;
    if (!p) continue;
    const cur = sellers.get(p.id) ?? { title: p.title, units: 0, revenue: 0 };
    cur.units += l.quantity;
    cur.revenue += amount;
    sellers.set(p.id, cur);
  }

  const pnl =
    metrics.length > 0
      ? buildPeriodPnl(
          metrics.map((m) => ({
            date: m.date,
            grossRevenue: toNum(m.grossRevenue),
            refunds: toNum(m.refunds),
            fees: toNum(m.fees),
            cogs: toNum(m.cogs),
          })),
          spend.map((s) => ({ date: s.date, spend: toNum(s.spend) }))
        )
      : null;

  const problems = audit
    .map((row) => describeActivity(row, t))
    .filter((l) => l.status === "error")
    .map((l) => `${l.agent}: ${l.text}`);

  return {
    storeName: store.name,
    day: dayStart.toISOString().slice(0, 10),
    currency,
    yesterday: {
      orders: orders.length,
      revenue: Math.round(revenue * 100) / 100,
      topSellers: Array.from(sellers.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5),
    },
    week: pnl ? { revenue: pnl.revenue, netProfit: pnl.netProfit, marginPct: pnl.marginPct } : null,
    pending: {
      count: pendingCount,
      items: pending.sort((a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9)).slice(0, 5),
    },
    problems: Array.from(new Set(problems)).slice(0, 5),
    openExceptions,
    support: { drafts, needsHuman },
    conversion: { serious: serious.length, worst: serious[0] ? { title: serious[0].title, score: serious[0].score } : null },
    spendByChannel: spendByChannel(spend.map((s) => ({ channel: s.channel, spend: toNum(s.spend) }))),
    voice: voiceData ? { summary: voiceData.summary, topComplaint: voiceData.complaints?.[0]?.theme ?? null } : null,
  };
}
