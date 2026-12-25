export interface DayInput {
  /** totalPrice is Shopify's *current* total, i.e. already net of refunds. */
  orders: { totalPrice: number; refunded: number; noFee?: boolean }[];
  // noFee: pagada a mano (efectivo, Zelle…), sin procesador que cobre comisión.
  /** unitCost is null when the variant has no COGS entry — not the same as a real $0 cost. */
  lines: { quantity: number; unitCost: number | null }[];
  feePercent: number;
  feeFixed: number;
}

/** Pagos que alguien registra a mano: ningún procesador cobra comisión por ellos en Shopify. */
const MANUAL_GATEWAYS = new Set([
  "cash",
  "zelle",
  "cash app",
  "other",
  "manual",
  "cash on delivery (cod)",
  "bank deposit",
  "money order",
]);

/** true solo si se cobró y TODOS los cobros fueron manuales. Sin datos de pago se asume comisión. */
export function paidByHand(transactions: { kind: string; status: string; gateway: string | null }[]): boolean {
  const paid = transactions.filter((t) => /^(sale|capture)$/i.test(t.kind) && /^success$/i.test(t.status));
  return paid.length > 0 && paid.every((t) => MANUAL_GATEWAYS.has((t.gateway ?? "").trim().toLowerCase()));
}

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * A line with no cost entry contributes nothing to cogs (the total is the same as counting it at
 * $0), but it's tracked separately instead of silently looking like a real $0 cost: while COGS
 * entry is incomplete, contributionProfit is overstated, and unknownCostLineItems/Units say by how
 * much of the day's volume, so the number stays honest about what it doesn't know.
 */
export function buildDailyMetric({ orders, lines, feePercent, feeFixed }: DayInput) {
  const net = orders.reduce((s, o) => s + o.totalPrice, 0);
  const refunds = orders.reduce((s, o) => s + o.refunded, 0);
  // Add refunds back so grossRevenue is pre-refund; otherwise they'd be subtracted twice.
  const grossRevenue = net + refunds;
  // Payment processors keep their fee on refunded sales, so fees use pre-refund revenue.
  const charged = orders.filter((o) => !o.noFee);
  const chargedRevenue = charged.reduce((s, o) => s + o.totalPrice + o.refunded, 0);
  const fees = (chargedRevenue * feePercent) / 100 + charged.length * feeFixed;
  const knownCostLines = lines.filter((l): l is { quantity: number; unitCost: number } => l.unitCost !== null);
  const unknownCostLines = lines.filter((l) => l.unitCost === null);
  const cogs = knownCostLines.reduce((s, l) => s + l.quantity * l.unitCost, 0);

  return {
    grossRevenue: cents(grossRevenue),
    refunds: cents(refunds),
    fees: cents(fees),
    cogs: cents(cogs),
    contributionProfit: cents(grossRevenue - refunds - fees - cogs),
    unknownCostLineItems: unknownCostLines.length,
    unknownCostUnits: unknownCostLines.reduce((s, l) => s + l.quantity, 0),
  };
}
