// Cierre diario de utilidad (DailyFinancialMetric) para TODOS los días con órdenes, haya o no
// gasto de Meta. Antes solo el rollup de Meta escribía estas filas, y una tienda sin Meta mostraba
// ventas pero nunca utilidad cerrada.
//
// El cálculo es el mismo para los dos caminos (computeDailyMetric → buildDailyMetric), así que un
// día con pauta y uno sin pauta quedan iguales; la pauta se resta aparte desde MetaSpendDaily.

import { prisma } from "@/lib/db";
import { buildDailyMetric, paidByHand } from "@/lib/finance/daily";

/** Días UTC (a medianoche) en los que hubo órdenes, sin repetir y en orden. Puro. */
export function utcOrderDays(placedAts: Date[]): Date[] {
  const keys = new Set(placedAts.map((d) => d.toISOString().slice(0, 10)));
  return Array.from(keys)
    .sort()
    .map((k) => new Date(`${k}T00:00:00.000Z`));
}

/** Recalcula un día desde las órdenes reales (las devoluciones tardías corrigen la fila). */
export async function computeDailyMetric(storeId: string, date: Date) {
  const startOfDay = new Date(date);
  startOfDay.setUTCHours(0, 0, 0, 0);
  const endOfDay = new Date(startOfDay);
  endOfDay.setUTCDate(endOfDay.getUTCDate() + 1);

  const [store, orders] = await Promise.all([
    prisma.store.findUniqueOrThrow({
      where: { id: storeId },
      select: { paymentFeePercent: true, paymentFeeFixed: true },
    }),
    prisma.order.findMany({
      where: { storeId, placedAt: { gte: startOfDay, lt: endOfDay } },
      select: {
        totalPrice: true,
        refunds: { select: { amount: true } },
        transactions: { select: { kind: true, status: true, gateway: true } },
        lineItems: { select: { quantity: true, variant: { select: { cost: true } } } },
      },
    }),
  ]);

  return buildDailyMetric({
    feePercent: store.paymentFeePercent.toNumber(),
    feeFixed: store.paymentFeeFixed.toNumber(),
    orders: orders.map((o) => ({
      totalPrice: o.totalPrice.toNumber(),
      refunded: o.refunds.reduce((sum, r) => sum + r.amount.toNumber(), 0),
      noFee: paidByHand(o.transactions),
    })),
    lines: orders.flatMap((o) =>
      o.lineItems.map((l) => ({ quantity: l.quantity, unitCost: l.variant?.cost?.toNumber() ?? null }))
    ),
  });
}

type PeriodOrder = {
  placedAt: Date;
  totalPrice: number;
  refunded: number;
  noFee?: boolean;
  lines: { quantity: number; unitCost: number | null }[];
};

/** Una fila por día UTC con órdenes, con la misma cuenta que el cierre nocturno. Pura. */
export function metricsByDay(orders: PeriodOrder[], fees: { feePercent: number; feeFixed: number }) {
  return utcOrderDays(orders.map((o) => o.placedAt)).map((date) => {
    const key = date.toISOString().slice(0, 10);
    const ofDay = orders.filter((o) => o.placedAt.toISOString().slice(0, 10) === key);
    return { date, ...buildDailyMetric({ ...fees, orders: ofDay, lines: ofDay.flatMap((o) => o.lines) }) };
  });
}

/**
 * Utilidad por día directo de las órdenes y los costos de AHORA. Es la única fuente para mostrar
 * utilidad en pantalla: DailyFinancialMetric se escribe de madrugada y solo cubre 14 días, así que
 * tras cargar un costo queda atrasada y cada pantalla mostraba una utilidad distinta.
 */
export async function loadPeriodMetrics(storeId: string, since: Date, until?: Date) {
  const [store, orders] = await Promise.all([
    prisma.store.findUniqueOrThrow({
      where: { id: storeId },
      select: { paymentFeePercent: true, paymentFeeFixed: true },
    }),
    prisma.order.findMany({
      where: { storeId, placedAt: { gte: since, ...(until ? { lt: until } : {}) } },
      select: {
        placedAt: true,
        totalPrice: true,
        refunds: { select: { amount: true } },
        transactions: { select: { kind: true, status: true, gateway: true } },
        lineItems: { select: { quantity: true, variant: { select: { cost: true } } } },
      },
    }),
  ]);
  return metricsByDay(
    orders.map((o) => ({
      placedAt: o.placedAt,
      totalPrice: o.totalPrice.toNumber(),
      refunded: o.refunds.reduce((sum, r) => sum + r.amount.toNumber(), 0),
      noFee: paidByHand(o.transactions),
      lines: o.lineItems.map((l) => ({ quantity: l.quantity, unitCost: l.variant?.cost?.toNumber() ?? null })),
    })),
    { feePercent: store.paymentFeePercent.toNumber(), feeFixed: store.paymentFeeFixed.toNumber() }
  );
}

/** Margen de contribución (0-1) de un grupo de días; null sin ingresos. Puro. */
export function contributionMargin(days: { grossRevenue: number; contributionProfit: number }[]): number | null {
  const revenue = days.reduce((s, d) => s + d.grossRevenue, 0);
  if (revenue <= 0) return null;
  return days.reduce((s, d) => s + d.contributionProfit, 0) / revenue;
}

/** Margen de contribución de los últimos 30 días. Un solo día (el último) es puro ruido. */
export async function loadContributionMargin(storeId: string, now = new Date()): Promise<number | null> {
  const since = new Date(now);
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCDate(since.getUTCDate() - 29);
  return contributionMargin(await loadPeriodMetrics(storeId, since));
}

/** Escribe (o corrige) la fila diaria de un día. */
export async function upsertDailyMetric(storeId: string, date: Date) {
  const { unknownCostLineItems, unknownCostUnits, ...metric } = await computeDailyMetric(storeId, date);
  const saved = await prisma.dailyFinancialMetric.upsert({
    where: { storeId_date: { storeId, date } },
    create: { storeId, date, ...metric },
    update: metric,
  });
  return { saved, unknownCostLineItems, unknownCostUnits };
}

/**
 * Cierra cada día con órdenes de los últimos `days` días. Lo llama el trabajo nocturno para cada
 * tienda; la ventana móvil corrige órdenes y devoluciones que llegan tarde.
 */
export async function rollupOrderDays(storeId: string, now: Date, days = 14) {
  const since = new Date(now);
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCDate(since.getUTCDate() - days);

  const orders = await prisma.order.findMany({
    where: { storeId, placedAt: { gte: since } },
    select: { placedAt: true },
  });

  let written = 0;
  const errors: string[] = [];
  for (const day of utcOrderDays(orders.map((o) => o.placedAt))) {
    try {
      await upsertDailyMetric(storeId, day);
      written++;
    } catch (err) {
      errors.push(`${day.toISOString().slice(0, 10)}: ${err instanceof Error ? err.message : "error"}`);
    }
  }
  return { written, errors };
}
