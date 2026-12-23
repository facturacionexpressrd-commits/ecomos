// Negotiation Agent: borrador para pedir mejor precio donde el margen es bajo. Solo usa el costo y
// las ventas reales; no inventa volúmenes ni precios de la competencia. No envía nada.

import type { T } from "@/lib/i18n";

export type NegotiationProduct = {
  id: string;
  title: string;
  supplier: string | null;
  price: number | null;
  cost: number | null;
  sold90: number;
};
export type NegotiationRow = NegotiationProduct & { price: number; cost: number; marginPct: number };

const TARGET_MARGIN_PCT = 50;

export function negotiationTargets(products: NegotiationProduct[]): NegotiationRow[] {
  return products
    .flatMap((p) =>
      p.price && p.price > 0 && p.cost !== null && p.cost > 0
        ? [{ ...p, price: p.price, cost: p.cost, marginPct: Math.round(((p.price - p.cost) / p.price) * 100) }]
        : [],
    )
    .filter((p) => p.marginPct < TARGET_MARGIN_PCT)
    .sort((a, b) => b.sold90 - a.sold90 || a.marginPct - b.marginPct);
}

export function negotiationDraft(p: NegotiationRow, cost: string, t: T): string {
  return [
    t("sup.draft.greeting", { supplier: p.supplier ?? t("sup.draft.team") }),
    "",
    t("sup.draft.current", { product: p.title, cost }),
    ...(p.sold90 > 0 ? [t("sup.draft.volume", { count: p.sold90 })] : []),
    t("sup.draft.ask"),
    "",
    t("sup.draft.thanks"),
  ].join("\n");
}
