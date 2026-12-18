import { describe, expect, it } from "vitest";
import { checkProduct, plainText, rankProducts, type CroProductInput } from "@/lib/cro/checks";

const words = (n: number) => Array.from({ length: n }, (_, i) => `palabra${i}`).join(" ");
const base: CroProductInput = {
  id: "p1",
  title: "Gorra negra",
  status: "ACTIVE",
  raw: { descriptionHtml: `<p>${words(120)}</p>`, mediaCount: { count: 5 }, seo: { title: "x", description: "y" } },
  variants: [{ price: 30, cost: 10, available: 8, compareAtPrice: null }],
  unitsSold30d: 4,
};
const codes = (p: CroProductInput) => checkProduct(p).findings.map((f) => f.code);

describe("checkProduct", () => {
  it("un producto completo y vendiendo saca 100", () => {
    expect(checkProduct(base)).toMatchObject({ score: 100, findings: [], synced: true });
  });
  it("detecta descripción, fotos y SEO", () => {
    expect(codes({ ...base, raw: { descriptionHtml: "", mediaCount: { count: 0 }, seo: {} } })).toEqual(expect.arrayContaining(["no_description", "no_images", "no_seo_description"]));
    expect(codes({ ...base, raw: { descriptionHtml: "<p>corta</p>", mediaCount: { count: 2 }, seo: { description: "d" } } })).toEqual(expect.arrayContaining(["short_description", "few_images"]));
  });
  it("sin campos sincronizados no opina de contenido", () => {
    const r = checkProduct({ ...base, raw: {} });
    expect(r.synced).toBe(false);
    expect(r.findings.map((f) => f.code)).not.toContain("no_description");
  });
  it("inventario, margen, precio tachado y ventas", () => {
    expect(codes({ ...base, variants: [{ price: 30, cost: 10, available: 0, compareAtPrice: null }] })).toContain("out_of_stock");
    expect(codes({ ...base, variants: [{ price: 30, cost: 25, available: 3, compareAtPrice: 20 }] })).toEqual(expect.arrayContaining(["thin_margin", "bad_compare_at"]));
    expect(codes({ ...base, unitsSold30d: 0 })).toContain("no_sales_30d");
    expect(codes({ ...base, status: "DRAFT", unitsSold30d: 0 })).not.toContain("no_sales_30d");
  });
  it("ordena peor puntaje primero y, empatados, el más vendido", () => {
    const a = { ...checkProduct(base), unitsSold30d: 4 };
    const b = { ...checkProduct({ ...base, id: "p2", unitsSold30d: 0 }), unitsSold30d: 0 };
    expect(rankProducts([a, b]).map((r) => r.id)).toEqual(["p2", "p1"]);
  });
  it("texto plano de HTML", () => {
    expect(plainText("<p>Hola&nbsp;<b>mundo</b></p><style>.x{}</style>")).toBe("Hola mundo");
  });
});
