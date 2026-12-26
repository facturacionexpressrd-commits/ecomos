// Agente de conversión (CRO): revisa cada producto de la tienda con reglas fijas sobre los datos
// que ya sincroniza Shopify y las ventas reales. No inventa métricas: lo que no podemos medir
// (sesiones, carritos abandonados) no aparece como hallazgo. Puro; probado en tests/cro.test.ts.

import { makeT, type T } from "@/lib/i18n";

export type CroSeverity = "alta" | "media" | "baja";

export type CroFinding = { code: string; severity: CroSeverity; text: string; fix: string };

export type CroProductInput = {
  id: string;
  title: string;
  status: string | null;
  raw: unknown;
  variants: { price: number | null; cost: number | null; available: number | null; compareAtPrice: number | null }[];
  unitsSold30d: number;
  /** Ventas reales de 30 días, línea por línea, ya con descuentos. */
  sales30d?: SoldLine[];
};

/** listPrice y cost son los actuales de la variante; null si no se conocen. */
export type SoldLine = { quantity: number; netAmount: number; listPrice: number | null; cost: number | null };

export type CroProductResult = { id: string; title: string; score: number; findings: CroFinding[]; synced: boolean };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Texto visible de un HTML de descripción (para contar palabras, no para mostrar). */
export function plainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Con menos unidades, un solo descuento parece una tendencia. */
const MIN_UNITS_FOR_PRICE = 3;

/** A qué precio se vende de verdad, frente al de lista y al costo. Solo cuenta lo que se conoce. */
export function realPrice(lines: SoldLine[]) {
  const sold = lines.filter((l) => l.quantity > 0);
  const priced = sold.filter((l) => l.listPrice !== null && l.listPrice > 0);
  const list = priced.reduce((s, l) => s + l.listPrice! * l.quantity, 0);
  const net = priced.reduce((s, l) => s + l.netAmount, 0);
  const units = priced.reduce((s, l) => s + l.quantity, 0);
  return {
    /** % por debajo del precio de lista; null con muy pocas ventas. */
    discountPct: units >= MIN_UNITS_FOR_PRICE && list > 0 ? Math.round((1 - net / list) * 100) : null,
    unitsBelowCost: sold.filter((l) => l.cost !== null && l.netAmount / l.quantity < l.cost).reduce((s, l) => s + l.quantity, 0),
  };
}

const WEIGHT: Record<CroSeverity, number> = { alta: 25, media: 12, baja: 5 };

export function checkProduct(p: CroProductInput, t: T = makeT("es")): CroProductResult {
  const raw = obj(p.raw);
  const findings: CroFinding[] = [];
  // Los campos de conversión llegaron con la sincronización de dic-2026: sin ellos no opinamos.
  const synced = typeof raw.descriptionHtml === "string";
  const add = (code: string, severity: CroSeverity, text: string, fix: string) => findings.push({ code, severity, text, fix });

  if (synced) {
    const words = plainText(String(raw.descriptionHtml)).split(" ").filter(Boolean).length;
    if (words === 0) add("no_description", "alta", t("cro.noDescription"), t("cro.noDescriptionFix"));
    else if (words < 40) add("short_description", "media", t("cro.shortDescription", { count: words }), t("cro.shortDescriptionFix"));

    const media = obj(raw.mediaCount).count;
    const mediaCount = typeof media === "number" ? media : null;
    if (mediaCount === 0) add("no_images", "alta", t("cro.noImages"), t("cro.noImagesFix"));
    else if (mediaCount !== null && mediaCount < 3) add("few_images", "media", mediaCount === 1 ? t("cro.oneImage") : t("cro.fewImages", { count: mediaCount }), t("cro.fewImagesFix"));

    const seo = obj(raw.seo);
    if (!seo.description) add("no_seo_description", "baja", t("cro.noSeo"), t("cro.noSeoFix"));
  }

  if (p.title.length > 80) add("long_title", "baja", t("cro.longTitle", { count: p.title.length }), t("cro.longTitleFix"));

  const active = (p.status ?? "").toUpperCase() === "ACTIVE";
  const tracked = p.variants.filter((v) => v.available !== null);
  if (active && tracked.length > 0 && tracked.every((v) => (v.available ?? 0) <= 0)) {
    add("out_of_stock", "alta", t("cro.outOfStock"), t("cro.outOfStockFix"));
  } else if (active && tracked.some((v) => (v.available ?? 0) <= 0)) {
    add("variant_out_of_stock", "baja", t("cro.variantOut"), t("cro.variantOutFix"));
  }

  const priced = p.variants.filter((v) => v.price !== null && v.cost !== null && v.price > 0);
  const thin = priced.filter((v) => (v.price! - v.cost!) / v.price! < 0.3);
  if (thin.length) add("thin_margin", "media", thin.length === 1 ? t("cro.thinOne") : t("cro.thinMany", { count: thin.length }), t("cro.thinFix"));
  if (p.variants.some((v) => v.cost === null)) add("missing_cost", "baja", t("cro.missingCost"), t("cro.missingCostFix"));
  if (p.variants.some((v) => v.compareAtPrice !== null && v.price !== null && v.compareAtPrice <= v.price)) {
    add("bad_compare_at", "baja", t("cro.compareAt"), t("cro.compareAtFix"));
  }

  const real = realPrice(p.sales30d ?? []);
  if (real.unitsBelowCost > 0) add("sold_below_cost", "alta", t("cro.belowCost", { count: real.unitsBelowCost }), t("cro.belowCostFix"));
  if (real.discountPct !== null && real.discountPct >= 25) add("deep_discount", "media", t("cro.deepDiscount", { pct: real.discountPct }), t("cro.deepDiscountFix"));

  if (active && p.unitsSold30d === 0) add("no_sales_30d", "media", t("cro.noSales"), t("cro.noSalesFix"));

  findings.sort((a, b) => WEIGHT[b.severity] - WEIGHT[a.severity]);
  const score = Math.max(0, 100 - findings.reduce((s, f) => s + WEIGHT[f.severity], 0));
  return { id: p.id, title: p.title, score, findings, synced };
}

/** Productos peor puntuados primero; empate: más vendidos primero (arreglarlos rinde más). */
export function rankProducts(results: (CroProductResult & { unitsSold30d: number })[]) {
  return [...results].sort((a, b) => a.score - b.score || b.unitsSold30d - a.unitsSold30d);
}
