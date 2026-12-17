// Cierre diario de utilidad (DailyFinancialMetric) para TODOS los días con órdenes, haya o no
// gasto de Meta. Antes solo el rollup de Meta escribía estas filas, y una tienda sin Meta mostraba
// ventas pero nunca utilidad cerrada.
//
// El cálculo es el mismo para los dos caminos (computeDailyMetric → buildDailyMetric), así que un
// día con pauta y uno sin pauta quedan iguales; la pauta se resta aparte desde MetaSpendDaily.

import { prisma } from "@/lib/db";
import { buildDailyMetric } from "@/lib/finance/daily";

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
    })),
    lines: orders.flatMap((o) =>
      o.lineItems.map((l) => ({ quantity: l.quantity, unitCost: l.variant?.cost?.toNumber() ?? null }))
    ),
  });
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
