// Validación pura del guardado masivo de costos (/api/variants/cost/bulk). Sin base de datos.

export type CostUpdate = { variantId: string; cost: number | null };

export const MAX_COST_UPDATES = 500;
const MAX_COST = 1_000_000;

/** Devuelve las actualizaciones válidas o un error legible. Un costo vacío (null) borra el costo. */
export function parseCostUpdates(input: unknown): { ok: true; updates: CostUpdate[] } | { ok: false; error: string } {
  if (!Array.isArray(input) || input.length === 0) return { ok: false, error: "No hay costos para guardar." };
  if (input.length > MAX_COST_UPDATES) return { ok: false, error: `Máximo ${MAX_COST_UPDATES} variantes por vez.` };

  const byId = new Map<string, CostUpdate>();
  for (const raw of input) {
    const item = raw as { variantId?: unknown; cost?: unknown };
    if (typeof item?.variantId !== "string" || item.variantId.length === 0) return { ok: false, error: "Variante inválida." };
    let cost: number | null;
    if (item.cost === null || item.cost === "") cost = null;
    else {
      cost = typeof item.cost === "number" ? item.cost : Number(item.cost);
      if (!Number.isFinite(cost) || cost < 0 || cost > MAX_COST) return { ok: false, error: "Hay un costo inválido." };
      cost = Math.round(cost * 100) / 100;
    }
    byId.set(item.variantId, { variantId: item.variantId, cost });
  }
  return { ok: true, updates: Array.from(byId.values()) };
}

/** "Cost per item" de Shopify como número; null si no está cargado o es 0. */
export function shopifyUnitCost(unitCost: { amount: string } | null | undefined): number | null {
  const amount = unitCost ? Number(unitCost.amount) : NaN;
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}
