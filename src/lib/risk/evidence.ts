// Chargeback Agent: junta en un solo texto lo que EcomOS sabe de una orden, para responder una
// disputa de pago. No envía nada: el comerciante lo revisa y lo pega en su pasarela. Pura.

import type { T } from "@/lib/i18n";

export type EvidenceOrder = {
  name: string;
  placedAt: Date;
  total: number;
  currency: string;
  financialStatus: string | null;
  customerName: string | null;
  customerEmail: string | null;
  priorOrders: number;
  lines: { title: string; quantity: number }[];
  transactions: { kind: string; status: string; gateway: string | null; amount: number; processedAt: Date | null }[];
  refunds: { amount: number; refundedAt: Date }[];
  shipments: { carrier: string | null; trackingNumber: string | null; deliveredAt: Date | null }[];
};

const day = (d: Date) => d.toISOString().slice(0, 10);

export function buildEvidence(o: EvidenceOrder, t: T): string {
  const amount = (n: number) => `${o.currency} ${n.toFixed(2)}`;
  const section = (title: string, rows: string[]) => [title, ...(rows.length ? rows : [t("risk.ev.none")]), ""];

  return [
    t("risk.ev.heading", { name: o.name }),
    "",
    `${t("risk.ev.date")}: ${day(o.placedAt)} (UTC)`,
    `${t("risk.ev.total")}: ${amount(o.total)}`,
    `${t("risk.ev.status")}: ${o.financialStatus ?? t("risk.ev.none")}`,
    `${t("risk.ev.customer")}: ${[o.customerName, o.customerEmail].filter(Boolean).join(" · ") || t("risk.ev.none")}`,
    `${t("risk.ev.prior")}: ${o.priorOrders}`,
    "",
    ...section(t("risk.ev.items"), o.lines.map((l) => `- ${l.quantity} × ${l.title}`)),
    ...section(
      t("risk.ev.payments"),
      o.transactions.map(
        (x) => `- ${x.processedAt ? day(x.processedAt) : "?"} · ${x.kind} · ${x.status} · ${x.gateway ?? "?"} · ${amount(x.amount)}`,
      ),
    ),
    ...section(t("risk.ev.refunds"), o.refunds.map((r) => `- ${day(r.refundedAt)} · ${amount(r.amount)}`)),
    ...section(
      t("risk.ev.shipping"),
      o.shipments.map((s) =>
        [
          `- ${s.carrier ?? "?"}`,
          s.trackingNumber ?? "?",
          s.deliveredAt ? t("risk.ev.delivered", { date: day(s.deliveredAt) }) : t("risk.ev.notDelivered"),
        ].join(" · "),
      ),
    ),
  ]
    .join("\n")
    .trim();
}
