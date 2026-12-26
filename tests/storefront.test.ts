import { describe, expect, it } from "vitest";
import { checkSeo, checkUx, metaFromDescription, splitStorewide, unsyncedCount, type StoreProduct } from "@/lib/storefront/checks";

const product = (raw: Record<string, unknown>, extra: Partial<StoreProduct> = {}): StoreProduct => ({
  id: "p1",
  title: "Hoodie",
  status: "ACTIVE",
  raw: { descriptionHtml: "", handle: "hoodie", seo: {}, ...raw },
  variantTitles: [],
  ...extra,
});

describe("metaFromDescription", () => {
  it("corta en una palabra completa sin pasar del máximo", () => {
    const out = metaFromDescription(`<p>${"algodón pesado ".repeat(30)}</p>`)!;
    expect(out.length).toBeLessThanOrEqual(155);
    expect(out).toMatch(/(algodón|pesado)…$/);
  });
  it("no sugiere nada con muy poco texto", () => {
    expect(metaFromDescription("<p>Muy corto.</p>")).toBeNull();
  });
});

describe("checkSeo", () => {
  it("marca meta descripción faltante y dirección con copy", () => {
    const [r] = checkSeo([product({ handle: "hoodie-copy" })]);
    expect(r.codes).toEqual(["no_meta_description", "copy_handle"]);
  });
  it("marca títulos repetidos e ignora borradores y sin sincronizar", () => {
    const ok = { seo: { description: "x".repeat(80) } };
    expect(checkSeo([product(ok), product(ok, { id: "p2" })]).map((r) => r.codes)).toEqual([["duplicate_title"], ["duplicate_title"]]);
    expect(checkSeo([product(ok, { status: "DRAFT" }), { ...product(ok), raw: {} }])).toEqual([]);
  });
});

describe("checkUx", () => {
  it("pide medidas cuando hay tallas", () => {
    const [r] = checkUx([product({ descriptionHtml: "<p>Returns in 14 days.</p>" }, { variantTitles: ["S / Black", "M / Black"] })]);
    expect(r.codes).toEqual(["no_size_guide"]);
  });
  it("no marca una ficha completa", () => {
    const html = "<p>Chest measurements in the size chart.</p><p>Free exchanges.</p>";
    expect(checkUx([product({ descriptionHtml: html }, { variantTitles: ["XL"] })])).toEqual([]);
  });
});

describe("splitStorewide", () => {
  const rows = [{ codes: ["a", "b"] }, { codes: ["a"] }, { codes: ["a"] }];
  it("separa lo que pasa en todos los productos", () => {
    expect(splitStorewide(rows, 3)).toEqual({ storewide: ["a"], items: [{ codes: ["b"] }] });
  });
  it("si un producto está bien, no es de toda la tienda", () => {
    expect(splitStorewide(rows, 4)).toEqual({ storewide: [], items: rows });
  });
});

describe("unsyncedCount", () => {
  it("cuenta solo los activos sin descripción sincronizada", () => {
    expect(unsyncedCount([product({}), { ...product({}), raw: {} }, { ...product({}), raw: {}, status: "DRAFT" }])).toBe(1);
  });
});
