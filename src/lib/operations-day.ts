// Operaciones de hoy: arma la línea de tiempo del día a partir de órdenes, envíos al proveedor e
// incidencias reales. Pura; la página consulta.

import { makeT, type MessageKey, type T } from "./i18n";
import { es } from "./i18n/es";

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
const ES = makeT("es");

// Traduce un código (estado, tipo) si el diccionario lo conoce; si no, devuelve el respaldo.
function label(t: T, group: "pay" | "sup" | "exc", code: string, fallback: string): string {
  const key = `ops.${group}.${code}`;
  return key in es ? t(key as MessageKey) : fallback;
}

export const paymentLabel = (s: string | null, t: T = ES) =>
  s ? label(t, "pay", s, s.toLowerCase()) : t("ops.pay.none");
export const supplierLabel = (s: string, t: T = ES) => label(t, "sup", s, s);
export const isPaid = (s: string | null) => !!s && PAID.has(s);

export function buildDayEvents(input: {
  orders: { name: string; placedAt: Date; total: string; financialStatus: string | null }[];
  supplierOrders: { orderName: string; supplier: string; status: string; at: Date }[];
  exceptions: { orderName: string; type: string; description: string; at: Date; resolved: boolean }[];
}, t: T = ES): DayEvent[] {
  const events: DayEvent[] = [
    ...input.orders.map((o) => ({
      at: o.placedAt,
      kind: "order" as const,
      title: t("ops.newOrder", { name: o.name }),
      detail: `${o.total} · ${paymentLabel(o.financialStatus, t)}`,
      status: isPaid(o.financialStatus) ? ("done" as const) : ("running" as const),
    })),
    ...input.supplierOrders.map((s) => ({
      at: s.at,
      kind: "supplier" as const,
      title: t("ops.supplierEvent", { name: s.orderName, supplier: s.supplier.toUpperCase() }),
      detail: supplierLabel(s.status, t),
      status: s.status === "cancelled" ? ("flagged" as const) : s.status === "pending" ? ("running" as const) : ("done" as const),
    })),
    ...input.exceptions.map((e) => ({
      at: e.at,
      kind: "exception" as const,
      title: t("ops.issueEvent", { name: e.orderName, type: label(t, "exc", e.type, e.type) }),
      detail: e.description,
      status: e.resolved ? ("done" as const) : ("flagged" as const),
    })),
  ];
  return events.sort((a, b) => b.at.getTime() - a.at.getTime());
}
