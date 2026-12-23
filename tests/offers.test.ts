import { describe, expect, it } from "vitest";
import { buildOffers, MIN_MARGIN_PCT, type OfferProduct } from "@/lib/offers/bundles";

const p = (id: string, price: number, cost: number | null, available: number | null = 5): OfferProduct => ({
  id,
  title: id,
  variants: [{ price, cost, available }],
});

describe("buildOffers", () => {
  it("usa lo comprado junto y respeta el margen mínimo", () => {
    const [o] = buildOffers([p("a", 60, 20), p("b", 40, 10)], [["a", "b"], ["b", "a", "a"]]);
    expect(o).toMatchObject({ basis: "bought_together", timesBought: 2, regularPrice: 100, offerPrice: 85, discountPct: 15 });
    expect(o.marginPct).toBeGreaterThanOrEqual(MIN_MARGIN_PCT);
  });
  it("baja el descuento antes de romper el margen, o no propone", () => {
    expect(buildOffers([p("a", 60, 34), p("b", 40, 22)], [])[0]).toMatchObject({ basis: "catalog", discountPct: 5 });
    expect(buildOffers([p("a", 60, 50), p("b", 40, 30)], [])).toEqual([]);
  });
  it("excluye agotados y productos sin costo", () => {
    expect(buildOffers([p("a", 60, 20), p("b", 30, null)], [])).toEqual([]);
    expect(buildOffers([p("a", 60, 20), p("b", 30, 5, 0)], [])).toEqual([]);
  });
});
