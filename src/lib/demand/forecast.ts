// Demand Agent: ritmo de venta por producto con las órdenes propias (sin fuentes externas) y para
// cuántos días alcanza el inventario. Puro; probado en tests/agents-growth.test.ts.

export type DemandProduct = { id: string; title: string; stock: number | null; units30: number; unitsPrev30: number };
export type DemandRow = DemandProduct & { daysLeft: number | null; changePct: number | null; restock: boolean };

export const RESTOCK_DAYS = 14;

/** Solo productos con ventas en 60 días. `stock` null = Shopify no lleva su inventario. */
export function forecastDemand(products: DemandProduct[]): DemandRow[] {
  return products
    .filter((p) => p.units30 > 0 || p.unitsPrev30 > 0)
    .map((p) => {
      const daysLeft = p.stock === null || p.units30 === 0 ? null : Math.floor(Math.max(0, p.stock) / (p.units30 / 30));
      // Con menos de 5 unidades antes, un porcentaje es ruido.
      const changePct = p.unitsPrev30 >= 5 ? Math.round(((p.units30 - p.unitsPrev30) / p.unitsPrev30) * 100) : null;
      return { ...p, daysLeft, changePct, restock: daysLeft !== null && daysLeft < RESTOCK_DAYS };
    })
    .sort((a, b) => Number(b.restock) - Number(a.restock) || b.units30 - a.units30);
}
