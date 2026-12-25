// Returns Agent: qué se devuelve, cuánto dinero salió y qué producto o talla vuelve más. Cuenta las
// devoluciones de las órdenes del periodo, así el % compara unidades de las mismas ventas. Solo lee.
// Puro; probado en tests/returns.test.ts.

export type ReturnsOrder = {
  /** Total devuelto en la orden, con envío e impuestos. Puede no tener líneas (ajuste de monto). */
  refundedAmount: number;
  lines: {
    productId: string | null;
    product: string | null;
    variantId: string | null;
    variant: string | null;
    sold: number;
    returned: number;
    refunded: number;
  }[];
};

export type ReturnsRow = { id: string; title: string; variant: string | null; sold: number; returned: number; refunded: number; pct: number };

export type ReturnsSummary = {
  orders: number;
  ordersWithRefund: number;
  sold: number;
  returned: number;
  /** null sin ventas: un % sobre cero no significa nada. */
  pct: number | null;
  refundedAmount: number;
  products: ReturnsRow[];
  variants: ReturnsRow[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const pctOf = (part: number, whole: number) => Math.round((part / whole) * 1000) / 10;

export function summarizeReturns(orders: ReturnsOrder[]): ReturnsSummary {
  const products = new Map<string, Omit<ReturnsRow, "pct">>();
  const variants = new Map<string, Omit<ReturnsRow, "pct">>();
  const add = (map: typeof products, id: string, title: string, variant: string | null, l: ReturnsOrder["lines"][number]) => {
    const row = map.get(id) ?? { id, title, variant, sold: 0, returned: 0, refunded: 0 };
    row.sold += l.sold;
    row.returned += l.returned;
    row.refunded += l.refunded;
    map.set(id, row);
  };

  let sold = 0;
  let returned = 0;
  for (const l of orders.flatMap((o) => o.lines)) {
    sold += l.sold;
    returned += l.returned;
    // Producto borrado en Shopify: suma en el total, pero no hay nombre para la tabla.
    if (l.productId && l.product) {
      add(products, l.productId, l.product, null, l);
      if (l.variantId) add(variants, l.variantId, l.product, l.variant, l);
    }
  }

  const rank = (map: typeof products): ReturnsRow[] =>
    Array.from(map.values())
      .filter((r) => r.returned > 0)
      .map((r) => ({ ...r, refunded: round2(r.refunded), pct: pctOf(r.returned, r.sold) }))
      .sort((a, b) => b.returned - a.returned || b.pct - a.pct);

  return {
    orders: orders.length,
    ordersWithRefund: orders.filter((o) => o.refundedAmount > 0 || o.lines.some((l) => l.returned > 0)).length,
    sold,
    returned,
    pct: sold > 0 ? pctOf(returned, sold) : null,
    refundedAmount: round2(orders.reduce((s, o) => s + o.refundedAmount, 0)),
    products: rank(products),
    variants: rank(variants),
  };
}
