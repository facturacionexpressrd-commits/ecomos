// Offer Builder Agent: propone combos de dos productos sin vender por debajo del margen mínimo.
// Primero lo que los clientes ya compraron junto; si no hay historial, una pareja del catálogo
// (y se dice que es del catálogo, no de compras). Solo productos con costo cargado. No publica nada.
// Puro; probado en tests/offers.test.ts.

export type OfferProduct = {
  id: string;
  title: string;
  variants: { price: number | null; cost: number | null; available: number | null }[];
};

export type Offer = {
  basis: "bought_together" | "catalog";
  timesBought: number;
  items: [string, string];
  regularPrice: number;
  offerPrice: number;
  discountPct: number;
  marginPct: number;
};

export const MIN_MARGIN_PCT = 40;
const DISCOUNTS = [15, 10, 5];
const MIN_TIMES = 2;
const MAX_OFFERS = 6;

type Priced = { id: string; title: string; price: number; cost: number };

// Conservador: el precio más bajo y el costo más alto entre las variantes. Sin costo, o agotado, fuera.
function priced(p: OfferProduct): Priced | null {
  if (p.variants.length === 0 || p.variants.some((v) => v.price === null || v.cost === null)) return null;
  if (p.variants.every((v) => v.available !== null && v.available <= 0)) return null;
  const price = Math.min(...p.variants.map((v) => v.price!));
  const cost = Math.max(...p.variants.map((v) => v.cost!));
  return price > 0 ? { id: p.id, title: p.title, price, cost } : null;
}

function offer(a: Priced, b: Priced, basis: Offer["basis"], timesBought: number): Offer | null {
  const regular = a.price + b.price;
  for (const discountPct of DISCOUNTS) {
    const offerPrice = Math.round(regular * (100 - discountPct)) / 100;
    const marginPct = Math.floor(((offerPrice - a.cost - b.cost) / offerPrice) * 100);
    if (marginPct >= MIN_MARGIN_PCT) {
      return { basis, timesBought, items: [a.title, b.title], regularPrice: regular, offerPrice, discountPct, marginPct };
    }
  }
  return null;
}

/** `orders`: los ids de producto de cada orden. */
export function buildOffers(products: OfferProduct[], orders: string[][]): Offer[] {
  const byId = new Map(products.map(priced).flatMap((p) => (p ? [[p.id, p] as const] : [])));

  const pairs = new Map<string, number>();
  for (const order of orders) {
    const ids = [...new Set(order)].filter((id) => byId.has(id)).sort();
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const key = `${ids[i]}|${ids[j]}`;
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
      }
    }
  }
  const together = [...pairs]
    .filter(([, n]) => n >= MIN_TIMES)
    .sort((a, b) => b[1] - a[1])
    .flatMap(([key, n]) => {
      const [a, b] = key.split("|");
      return offer(byId.get(a)!, byId.get(b)!, "bought_together", n) ?? [];
    });
  if (together.length) return together.slice(0, MAX_OFFERS);

  // Sin historial: cada artículo principal (los más caros) con un complemento de a lo sumo 70% de su precio.
  const sorted = [...byId.values()].sort((a, b) => b.price - a.price);
  const used = new Set<string>();
  const out: Offer[] = [];
  for (const main of sorted) {
    if (out.length >= MAX_OFFERS) break;
    if (used.has(main.id)) continue;
    for (let i = sorted.length - 1; i >= 0; i--) {
      const extra = sorted[i];
      if (extra.id === main.id || used.has(extra.id) || extra.price > main.price * 0.7) continue;
      const o = offer(main, extra, "catalog", 0);
      if (!o) continue;
      used.add(main.id).add(extra.id);
      out.push(o);
      break;
    }
  }
  return out;
}
