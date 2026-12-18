import { describe, expect, it } from "vitest";
import { parseCostUpdates, MAX_COST_UPDATES, shopifyUnitCost } from "@/lib/variant-costs";

describe("parseCostUpdates", () => {
  it("acepta números y textos, redondea a centavos y vacío borra el costo", () => {
    expect(parseCostUpdates([{ variantId: "a", cost: "12.345" }, { variantId: "b", cost: "" }, { variantId: "c", cost: 4 }])).toEqual({
      ok: true,
      updates: [
        { variantId: "a", cost: 12.35 },
        { variantId: "b", cost: null },
        { variantId: "c", cost: 4 },
      ],
    });
  });
  it("rechaza costos negativos o no numéricos", () => {
    expect(parseCostUpdates([{ variantId: "a", cost: -1 }]).ok).toBe(false);
    expect(parseCostUpdates([{ variantId: "a", cost: "abc" }]).ok).toBe(false);
  });
  it("rechaza listas vacías o demasiado grandes", () => {
    expect(parseCostUpdates([]).ok).toBe(false);
    expect(parseCostUpdates(Array.from({ length: MAX_COST_UPDATES + 1 }, (_, i) => ({ variantId: `v${i}`, cost: 1 }))).ok).toBe(false);
  });
  it("la misma variante dos veces queda con el último valor", () => {
    const r = parseCostUpdates([{ variantId: "a", cost: 1 }, { variantId: "a", cost: 2 }]);
    expect(r).toEqual({ ok: true, updates: [{ variantId: "a", cost: 2 }] });
  });
});

describe("shopifyUnitCost", () => {
  it("toma el costo de Shopify solo si está cargado y es mayor que 0", () => {
    expect(shopifyUnitCost({ amount: "7.50" })).toBe(7.5);
    expect(shopifyUnitCost({ amount: "0.00" })).toBeNull();
    expect(shopifyUnitCost(null)).toBeNull();
  });
});
