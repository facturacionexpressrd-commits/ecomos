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

export type VariantDemand = { title: string; stock: number | null; units30: number };
export type VariantAlert = { title: string; daysLeft: number };

/**
 * Tallas o colores que se venden y se acaban pronto. El total del producto puede verse sano y la M
 * estar agotada. 0 = ya no queda. Sin inventario en Shopify (null) o sin ventas, no se opina.
 */
export function variantsRunningOut(variants: VariantDemand[]): VariantAlert[] {
  return variants
    .flatMap((v) => {
      if (v.stock === null || v.units30 <= 0) return [];
      const daysLeft = Math.floor(Math.max(0, v.stock) / (v.units30 / 30));
      return daysLeft < RESTOCK_DAYS ? [{ title: v.title, daysLeft }] : [];
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);
}
