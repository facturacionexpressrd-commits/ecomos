// Qué órdenes faltan por enviar cuando la tienda despacha ella misma. Junta lo que dice Shopify, lo
// marcado en EcomOS y el proveedor. Puro; probado en tests/purchasing.test.ts.

/** unknown: Shopify aún no ha dicho si se entregó (órdenes sincronizadas antes de dic-2026). */
export type ShipState = "shipped" | "partial" | "pending" | "unknown" | "none";

export type ShipInput = {
  raw: unknown;
  financialStatus: string | null;
  dispatched: boolean;
  /** Estado del pedido al proveedor (CJ), si hay. */
  supplierStatus?: string | null;
};

const PAID = new Set(["PAID", "PARTIALLY_PAID", "PARTIALLY_REFUNDED"]);

export function shipState(o: ShipInput): ShipState {
  const raw = (o.raw && typeof o.raw === "object" ? o.raw : {}) as { displayFulfillmentStatus?: unknown; cancelledAt?: unknown };
  if (o.dispatched || o.supplierStatus === "shipped" || o.supplierStatus === "delivered") return "shipped";
  const f = typeof raw.displayFulfillmentStatus === "string" ? raw.displayFulfillmentStatus.toUpperCase() : null;
  if (f === "FULFILLED") return "shipped";
  // Cancelada, devuelta al inventario o sin pagar: no hay nada que enviar.
  if (raw.cancelledAt || f === "RESTOCKED") return "none";
  if (!PAID.has((o.financialStatus ?? "").toUpperCase())) return "none";
  if (f === "PARTIALLY_FULFILLED") return "partial";
  return f ? "pending" : "unknown";
}
