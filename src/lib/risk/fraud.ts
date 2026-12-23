// Fraud Agent: señales de riesgo por orden con los datos que EcomOS ya sincroniza de Shopify.
// Son señales para que una persona revise, no un veredicto: aquí no se cancela ni reembolsa nada.
// No hay IP ni direcciones, así que no se opina sobre eso. Pura; probada en tests/risk.test.ts.

export type FraudOrder = {
  id: string;
  customerId: string | null;
  total: number;
  currency: string;
  placedAt: Date;
  lines: { variantId: string | null; quantity: number }[];
  transactions: { status: string }[];
  refunded: boolean;
};

export type FraudSignalCode = "high_value" | "rapid_orders" | "bulk_quantity" | "failed_payments" | "repeat_refunds";
export type FraudSignal = { code: FraudSignalCode; count: number };
export type FraudResult = { orderId: string; level: "alta" | "media"; score: number; signals: FraudSignal[] };

const WEIGHT: Record<FraudSignalCode, number> = {
  failed_payments: 40,
  rapid_orders: 30,
  repeat_refunds: 30,
  high_value: 25,
  bulk_quantity: 20,
};
const DAY_MS = 24 * 60 * 60 * 1000;
/** Menos órdenes que esto y el "ticket normal" de la tienda no significa nada. */
const MIN_BASELINE = 5;

export function scoreOrders(orders: FraudOrder[]): FraudResult[] {
  // La mediana por moneda: un pedido enorme no mueve la referencia contra la que se mide.
  const totals = new Map<string, number[]>();
  for (const o of orders) totals.set(o.currency, [...(totals.get(o.currency) ?? []), o.total]);
  const median = new Map<string, number>();
  for (const [currency, xs] of totals) {
    if (xs.length < MIN_BASELINE) continue;
    const s = [...xs].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    median.set(currency, s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
  }

  const byCustomer = new Map<string, FraudOrder[]>();
  for (const o of orders) {
    if (o.customerId) byCustomer.set(o.customerId, [...(byCustomer.get(o.customerId) ?? []), o]);
  }

  const results: FraudResult[] = [];
  for (const o of orders) {
    const signals: FraudSignal[] = [];
    const base = median.get(o.currency);
    if (base && o.total >= base * 3) signals.push({ code: "high_value", count: Math.round(o.total / base) });

    const own = o.customerId ? (byCustomer.get(o.customerId) ?? []) : [];
    const rapid = own.filter((x) => Math.abs(x.placedAt.getTime() - o.placedAt.getTime()) <= DAY_MS).length;
    if (rapid >= 3) signals.push({ code: "rapid_orders", count: rapid });
    const refunds = own.filter((x) => x.id !== o.id && x.refunded).length;
    if (refunds >= 2) signals.push({ code: "repeat_refunds", count: refunds });

    const perVariant = new Map<string, number>();
    for (const l of o.lines) {
      if (l.variantId) perVariant.set(l.variantId, (perVariant.get(l.variantId) ?? 0) + l.quantity);
    }
    const bulk = Math.max(0, ...perVariant.values());
    if (bulk >= 5) signals.push({ code: "bulk_quantity", count: bulk });

    const failed = o.transactions.filter((t) => ["FAILURE", "ERROR"].includes(t.status.toUpperCase())).length;
    if (failed >= 2) signals.push({ code: "failed_payments", count: failed });

    if (signals.length === 0) continue;
    const score = Math.min(100, signals.reduce((s, x) => s + WEIGHT[x.code], 0));
    results.push({ orderId: o.id, score, level: score >= 40 ? "alta" : "media", signals });
  }
  return results.sort((a, b) => b.score - a.score);
}
