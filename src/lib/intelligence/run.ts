// Corre las alertas diarias para cada tienda (lo llama el trabajo de las 7:00). Cada alerta queda en
// AuditLog como anomaly.detected — una por tipo y día —, y desde ahí la leen Actividad, el brief de
// la mañana y El Cerebro. Solo lee y avisa: no pausa campañas ni cambia nada.

import { prisma } from "@/lib/db";
import { reportError } from "@/lib/alerts";
import { detectAnomalies, fillDays } from "./anomalies";

const DAYS = 15;

export async function runAnomalyChecks(stores: { id: string; organizationId: string }[], now: Date) {
  let alerts = 0;
  for (const store of stores) {
    try {
      alerts += await checkStore(store, now);
    } catch (err) {
      await reportError(err, { where: "runAnomalyChecks", storeId: store.id });
    }
  }
  return { alerts };
}

async function checkStore(store: { id: string; organizationId: string }, now: Date): Promise<number> {
  const storeId = store.id;
  const todayStart = new Date(now);
  todayStart.setUTCHours(0, 0, 0, 0);
  const from = new Date(todayStart);
  from.setUTCDate(from.getUTCDate() - DAYS);
  const yesterday = new Date(todayStart);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yKey = yesterday.toISOString().slice(0, 10);

  const [orders, metrics, spend, latestOrder] = await Promise.all([
    prisma.order.findMany({ where: { storeId, placedAt: { gte: from, lt: todayStart } }, select: { placedAt: true } }),
    prisma.dailyFinancialMetric.findMany({
      where: { storeId, date: { gte: from, lt: todayStart } },
      select: { date: true, grossRevenue: true, refunds: true },
    }),
    prisma.metaSpendDaily.findMany({ where: { storeId, date: { gte: from, lt: todayStart } }, select: { date: true, spend: true } }),
    prisma.order.findFirst({ where: { storeId }, orderBy: { placedAt: "desc" }, select: { currency: true } }),
  ]);

  const rows = new Map<string, { orders: number; revenue: number; refunds: number; adSpend: number }>();
  const row = (k: string) => {
    let r = rows.get(k);
    if (!r) rows.set(k, (r = { orders: 0, revenue: 0, refunds: 0, adSpend: 0 }));
    return r;
  };
  for (const o of orders) row(o.placedAt.toISOString().slice(0, 10)).orders++;
  for (const m of metrics) {
    const r = row(m.date.toISOString().slice(0, 10));
    r.revenue += m.grossRevenue.toNumber();
    r.refunds += m.refunds.toNumber();
  }
  for (const s of spend) row(s.date.toISOString().slice(0, 10)).adSpend += s.spend.toNumber();

  const currency = latestOrder?.currency ?? "USD";
  const fmt = (n: number) => new Intl.NumberFormat("es-DO", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  const found = detectAnomalies(fillDays(from, DAYS, rows), fmt);
  if (found.length === 0) return 0;

  // Una fila por tipo y día: si el trabajo corre dos veces, no se duplica.
  const since = new Date(now);
  since.setUTCHours(since.getUTCHours() - 20);
  const existing = await prisma.auditLog.findMany({
    where: { storeId, action: "anomaly.detected", createdAt: { gte: since } },
    select: { metadata: true },
  });
  const seen = new Set(
    existing.map((e) => {
      const m = (e.metadata ?? {}) as { type?: unknown; day?: unknown };
      return `${String(m.type)}:${String(m.day)}`;
    })
  );
  const fresh = found.filter((a) => !seen.has(`${a.type}:${yKey}`));
  if (fresh.length === 0) return 0;

  await prisma.auditLog.createMany({
    data: fresh.map((a) => ({
      organizationId: store.organizationId,
      storeId,
      action: "anomaly.detected",
      metadata: { type: a.type, severity: a.severity, message: a.message, day: yKey },
    })),
  });
  return fresh.filter((a) => a.severity === "alert").length;
}
