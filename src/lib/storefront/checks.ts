// SEO Agent y UX Agent: reglas fijas sobre lo que Shopify ya sincroniza de cada producto activo.
// Lo que CRO ya revisa (fotos, inventario, descripción corta) no se repite aquí.
// Puro; probado en tests/storefront.test.ts.

import { plainText } from "@/lib/cro/checks";

export type StoreProduct = { id: string; title: string; status: string | null; raw: unknown; variantTitles: (string | null)[] };

export type SeoCode = "no_meta_description" | "short_meta_description" | "long_meta_description" | "long_title" | "duplicate_title" | "copy_handle";
export type UxCode = "wall_of_text" | "no_size_guide" | "no_returns_info";
export type SeoResult = { id: string; title: string; codes: SeoCode[]; suggestedDescription: string | null };
export type UxResult = { id: string; title: string; codes: UxCode[] };

const META_MAX = 160;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Productos activos que aún no traen descripción: no se revisan y hay que decirlo. */
export function unsyncedCount(products: StoreProduct[]): number {
  return products.filter((p) => (p.status ?? "").toUpperCase() === "ACTIVE" && !usable(p)).length;
}

// Sin descriptionHtml el producto aún no se ha sincronizado con estos campos: no se opina.
const usable = (p: StoreProduct) => (p.status ?? "").toUpperCase() === "ACTIVE" && typeof obj(p.raw).descriptionHtml === "string";

/** Recorta la descripción del producto en una palabra completa. No agrega nada que no esté escrito. */
export function metaFromDescription(html: string, max = 155): string | null {
  const text = plainText(html);
  if (text.split(" ").length < 8) return null;
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;:.-]+$/, "")}…`;
}

export function checkSeo(products: StoreProduct[]): SeoResult[] {
  const active = products.filter(usable);
  const titleOf = (p: StoreProduct) => str(obj(obj(p.raw).seo).title) || p.title;
  const seen = new Map<string, number>();
  for (const p of active) {
    const key = titleOf(p).toLowerCase();
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }

  return active.flatMap((p) => {
    const raw = obj(p.raw);
    const meta = str(obj(raw.seo).description);
    const codes: SeoCode[] = [];
    if (!meta) codes.push("no_meta_description");
    else if (meta.length < 50) codes.push("short_meta_description");
    else if (meta.length > META_MAX) codes.push("long_meta_description");
    if (titleOf(p).length > 60) codes.push("long_title");
    if ((seen.get(titleOf(p).toLowerCase()) ?? 0) > 1) codes.push("duplicate_title");
    if (/(^|-)(copy|copia)(-|$)/i.test(str(raw.handle))) codes.push("copy_handle");
    if (codes.length === 0) return [];
    const needsMeta = codes.some((c) => c.endsWith("meta_description"));
    return [{ id: p.id, title: p.title, codes, suggestedDescription: needsMeta ? metaFromDescription(String(raw.descriptionHtml)) : null }];
  });
}

const SIZE_VARIANT = /(^|[\s/])(xxs|xs|s|m|l|xl|xxl|2xl|3xl)([\s/]|$)/i;
const SIZE_INFO = /size|sizing|talla|medida|measure|chest|pecho|fit\b/i;
const RETURNS_INFO = /return|refund|exchange|devoluci|reembolso|cambios/i;

export function checkUx(products: StoreProduct[]): UxResult[] {
  return products.filter(usable).flatMap((p) => {
    const html = String(obj(p.raw).descriptionHtml);
    const text = plainText(html);
    const codes: UxCode[] = [];
    const breaks = (html.match(/<(p|li|br|h[1-6])[\s/>]/gi) ?? []).length;
    if (text.split(" ").length >= 80 && breaks < 2) codes.push("wall_of_text");
    if (p.variantTitles.some((v) => v && SIZE_VARIANT.test(v)) && !SIZE_INFO.test(text)) codes.push("no_size_guide");
    if (!RETURNS_INFO.test(text)) codes.push("no_returns_info");
    return codes.length ? [{ id: p.id, title: p.title, codes }] : [];
  });
}

/**
 * Un aviso que sale en TODOS los productos revisados es un arreglo de la tienda (una plantilla, una
 * política), no doce tareas: se separa para mostrarlo una sola vez.
 */
export function splitStorewide<R extends { codes: string[] }>(results: R[], checked: number): { storewide: R["codes"]; items: R[] } {
  if (checked < 3) return { storewide: [], items: results };
  const counts = new Map<string, number>();
  for (const c of results.flatMap((r) => r.codes)) counts.set(c, (counts.get(c) ?? 0) + 1);
  const storewide = Array.from(counts).filter(([, n]) => n === checked).map(([c]) => c);
  const items = results.map((r) => ({ ...r, codes: r.codes.filter((c) => !storewide.includes(c)) })).filter((r) => r.codes.length > 0);
  return { storewide, items };
}
