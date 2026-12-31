// Supplier Scoring: nota de cada proveedor según sus compras registradas en EcomOS. Tres medidas:
// llegó a tiempo, llegó completo y cómo se movió el precio. Sin historial no hay nota, no un cero.
// Puro; probado en tests/supplier-scoring.test.ts.

import { dayKey } from "@/lib/day";

export type ScoredPurchase = {
  status: string;
  orderedAt: Date;
  /** Fecha sin hora, guardada a medianoche UTC. */
  expectedAt: Date | null;
  receivedAt: Date | null;
  items: { variantId: string | null; quantity: number; received: number; unitCost: number }[];
};

export type SupplierScore = {
  /** 0–100; null si todavía no hay ninguna compra que evaluar. */
  score: number | null;
  purchases: number;
  onTimePct: number | null;
  filledPct: number | null;
  /** Cambio promedio del costo entre la primera y la última compra de la misma variante. */
  priceChangePct: number | null;
};

const WEIGHTS = { onTime: 0.5, filled: 0.3, price: 0.2 };

export function scoreSupplier(all: ScoredPurchase[], now: Date): SupplierScore {
  const today = dayKey(now);
  const purchases = all.filter((p) => p.status !== "cancelled").sort((a, b) => a.orderedAt.getTime() - b.orderedAt.getTime());
  const due = (p: ScoredPurchase) => p.expectedAt?.toISOString().slice(0, 10) ?? null;
  const overdue = (p: ScoredPurchase) => p.status !== "received" && due(p) !== null && due(p)! < today;

  // Una compra que aún no vence no cuenta ni a favor ni en contra.
  const closed = purchases.filter((p) => p.status === "received" || overdue(p));
  const dated = closed.filter((p) => due(p) !== null && (overdue(p) || p.receivedAt));
  const onTimePct = dated.length ? pct(dated.filter((p) => !overdue(p) && dayKey(p.receivedAt!) <= due(p)!).length / dated.length) : null;

  const units = closed.flatMap((p) => p.items);
  const ordered = units.reduce((s, i) => s + i.quantity, 0);
  const filledPct = ordered > 0 ? pct(units.reduce((s, i) => s + Math.min(i.received, i.quantity), 0) / ordered) : null;

  const costs = new Map<string, number[]>();
  for (const p of purchases) for (const i of p.items) if (i.variantId && i.unitCost > 0) costs.set(i.variantId, [...(costs.get(i.variantId) ?? []), i.unitCost]);
  const changes = [...costs.values()].filter((c) => c.length > 1).map((c) => (c.at(-1)! - c[0]) / c[0]);
  const priceChangePct = changes.length ? pct(changes.reduce((s, c) => s + c, 0) / changes.length) : null;

  // Cada punto porcentual de aumento resta 5; mantener o bajar el precio vale 100.
  const price = priceChangePct === null ? null : Math.max(0, 100 - 5 * Math.max(0, priceChangePct));
  const parts = [
    { value: onTimePct, weight: WEIGHTS.onTime },
    { value: filledPct, weight: WEIGHTS.filled },
    { value: price, weight: WEIGHTS.price },
  ].flatMap((p) => (p.value === null ? [] : [{ value: p.value, weight: p.weight }]));
  const weight = parts.reduce((s, p) => s + p.weight, 0);
  const score = closed.length > 0 && weight > 0 ? Math.round(parts.reduce((s, p) => s + p.value * p.weight, 0) / weight) : null;
  return { score, purchases: purchases.length, onTimePct, filledPct, priceChangePct };
}

const pct = (n: number) => Math.round(n * 100);
