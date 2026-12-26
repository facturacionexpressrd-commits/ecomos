// Utilidad de UNA orden, con la misma cuenta que Finanzas (buildDailyMetric), para que el Centro de
// órdenes y el P&L nunca se contradigan. Puro; probado en tests/order-profit.test.ts.

import { buildDailyMetric } from "@/lib/finance/daily";

export type OrderProfitInput = {
  totalPrice: number;
  refunded: number;
  noFee?: boolean;
  lines: { quantity: number; unitCost: number | null }[];
};

/** null cuando falta el costo de algo vendido: "no sabemos" no es lo mismo que $0. */
export function orderProfit(order: OrderProfitInput, fees: { feePercent: number; feeFixed: number }): number | null {
  if (order.lines.length === 0) return null;
  const m = buildDailyMetric({ ...fees, orders: [order], lines: order.lines });
  return m.unknownCostUnits > 0 ? null : m.contributionProfit;
}
