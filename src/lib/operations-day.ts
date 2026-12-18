// Operaciones de hoy: arma la línea de tiempo del día a partir de órdenes, envíos al proveedor e
// incidencias reales. Pura; la página consulta.

/** RD no tiene horario de verano: UTC-4 todo el año. */
const RD_OFFSET_MS = 4 * 60 * 60 * 1000;

/** Medianoche de hoy en hora de RD, como instante UTC. */
export function startOfRdDay(now: Date): Date {
  const local = new Date(now.getTime() - RD_OFFSET_MS);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() + RD_OFFSET_MS);
}

export type DayEvent = {
  at: Date;
  kind: "order" | "supplier" | "exception";
  title: string;
  detail: string;
  status: "done" | "running" | "flagged";
};

const PAID = new Set(["PAID", "PARTIALLY_PAID"]);
const PAYMENT_ES: Record<string, string> = {
  PAID: "pagada",
  PARTIALLY_PAID: "pago parcial",
  PENDING: "pago pendiente",
  AUTHORIZED: "pago autorizado",
  REFUNDED: "reembolsada",
  PARTIALLY_REFUNDED: "reembolso parcial",
  VOIDED: "anulada",
  EXPIRED: "pago vencido",
};
const SUPPLIER_ES: Record<string, string> = {
  pending: "pendiente",
  confirmed: "confirmada por el proveedor",
  shipped: "enviada",
  delivered: "entregada",
  cancelled: "cancelada",
};
const EXCEPTION_ES: Record<string, string> = {
  out_of_stock: "sin stock",
  address_invalid: "dirección inválida",
  payment_failed: "pago fallido",
  customs_delay: "retraso en aduana",
  damage_in_transit: "daño en tránsito",
  carrier_exception: "problema con la transportadora",
  supplier_error: "error del proveedor",
  other: "otro",
};

export const paymentLabel = (s: string | null) => (s ? (PAYMENT_ES[s] ?? s.toLowerCase()) : "sin estado de pago");
export const supplierLabel = (s: string) => SUPPLIER_ES[s] ?? s;
export const isPaid = (s: string | null) => !!s && PAID.has(s);

export function buildDayEvents(input: {
  orders: { name: string; placedAt: Date; total: string; financialStatus: string | null }[];
  supplierOrders: { orderName: string; supplier: string; status: string; at: Date }[];
  exceptions: { orderName: string; type: string; description: string; at: Date; resolved: boolean }[];
}): DayEvent[] {
  const events: DayEvent[] = [
    ...input.orders.map((o) => ({
      at: o.placedAt,
      kind: "order" as const,
      title: `Nueva orden ${o.name}`,
      detail: `${o.total} · ${paymentLabel(o.financialStatus)}`,
      status: isPaid(o.financialStatus) ? ("done" as const) : ("running" as const),
    })),
    ...input.supplierOrders.map((s) => ({
      at: s.at,
      kind: "supplier" as const,
      title: `Orden ${s.orderName} → ${s.supplier.toUpperCase()}`,
      detail: supplierLabel(s.status),
      status: s.status === "cancelled" ? ("flagged" as const) : s.status === "pending" ? ("running" as const) : ("done" as const),
    })),
    ...input.exceptions.map((e) => ({
      at: e.at,
      kind: "exception" as const,
      title: `Incidencia en ${e.orderName}: ${EXCEPTION_ES[e.type] ?? e.type}`,
      detail: e.description,
      status: e.resolved ? ("done" as const) : ("flagged" as const),
    })),
  ];
  return events.sort((a, b) => b.at.getTime() - a.at.getTime());
}
