// Agente de conversión (CRO): revisa cada producto de la tienda con reglas fijas sobre los datos
// que ya sincroniza Shopify y las ventas reales. No inventa métricas: lo que no podemos medir
// (sesiones, carritos abandonados) no aparece como hallazgo. Puro; probado en tests/cro.test.ts.

export type CroSeverity = "alta" | "media" | "baja";

export type CroFinding = { code: string; severity: CroSeverity; text: string; fix: string };

export type CroProductInput = {
  id: string;
  title: string;
  status: string | null;
  raw: unknown;
  variants: { price: number | null; cost: number | null; available: number | null; compareAtPrice: number | null }[];
  unitsSold30d: number;
};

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

const WEIGHT: Record<CroSeverity, number> = { alta: 25, media: 12, baja: 5 };

export function checkProduct(p: CroProductInput): CroProductResult {
  const raw = obj(p.raw);
  const findings: CroFinding[] = [];
  // Los campos de conversión llegaron con la sincronización de dic-2026: sin ellos no opinamos.
  const synced = typeof raw.descriptionHtml === "string";
  const add = (code: string, severity: CroSeverity, text: string, fix: string) => findings.push({ code, severity, text, fix });

  if (synced) {
    const words = plainText(String(raw.descriptionHtml)).split(" ").filter(Boolean).length;
    if (words === 0) add("no_description", "alta", "No tiene descripción.", "Escribe una descripción con beneficios, medidas y materiales (el generador de copy la redacta).");
    else if (words < 40) add("short_description", "media", `La descripción es muy corta (${words} palabras).`, "Amplíala a 80–200 palabras: qué resuelve, para quién, medidas, envío y devoluciones.");

    const media = obj(raw.mediaCount).count;
    const mediaCount = typeof media === "number" ? media : null;
    if (mediaCount === 0) add("no_images", "alta", "No tiene fotos.", "Sube al menos 4 fotos: producto solo, en uso, detalle y escala.");
    else if (mediaCount !== null && mediaCount < 3) add("few_images", "media", `Solo tiene ${mediaCount} ${mediaCount === 1 ? "foto" : "fotos"}.`, "Llega a 4–6 fotos o un video corto en uso.");

    const seo = obj(raw.seo);
    if (!seo.description) add("no_seo_description", "baja", "Sin meta descripción para Google.", "Agrega una meta descripción de ~150 caracteres con la palabra clave principal.");
  }

  if (p.title.length > 80) add("long_title", "baja", `El título es largo (${p.title.length} caracteres).`, "Déjalo en menos de 70 caracteres: nombre + beneficio principal.");

  const active = (p.status ?? "").toUpperCase() === "ACTIVE";
  const tracked = p.variants.filter((v) => v.available !== null);
  if (active && tracked.length > 0 && tracked.every((v) => (v.available ?? 0) <= 0)) {
    add("out_of_stock", "alta", "Está activo pero sin inventario en ninguna variante.", "Repón inventario o ocúltalo para no gastar pauta en un producto agotado.");
  } else if (active && tracked.some((v) => (v.available ?? 0) <= 0)) {
    add("variant_out_of_stock", "baja", "Algunas variantes están agotadas.", "Repón o desactiva esas variantes.");
  }

  const priced = p.variants.filter((v) => v.price !== null && v.cost !== null && v.price > 0);
  const thin = priced.filter((v) => (v.price! - v.cost!) / v.price! < 0.3);
  if (thin.length) add("thin_margin", "media", `${thin.length} ${thin.length === 1 ? "variante deja" : "variantes dejan"} menos de 30% de margen antes de pauta.`, "Sube el precio o busca mejor costo: con pauta, ese margen suele dar pérdida.");
  if (p.variants.some((v) => v.cost === null)) add("missing_cost", "baja", "Falta el costo de alguna variante.", "Carga el costo para medir el margen real.");
  if (p.variants.some((v) => v.compareAtPrice !== null && v.price !== null && v.compareAtPrice <= v.price)) {
    add("bad_compare_at", "baja", "El precio tachado es igual o menor que el precio.", "Corrige o quita el precio tachado: confunde al cliente.");
  }

  if (active && p.unitsSold30d === 0) add("no_sales_30d", "media", "Activo y sin ventas en 30 días.", "Revisa foto principal, precio y oferta; si sigue igual, deja de anunciarlo.");

  findings.sort((a, b) => WEIGHT[b.severity] - WEIGHT[a.severity]);
  const score = Math.max(0, 100 - findings.reduce((s, f) => s + WEIGHT[f.severity], 0));
  return { id: p.id, title: p.title, score, findings, synced };
}

/** Productos peor puntuados primero; empate: más vendidos primero (arreglarlos rinde más). */
export function rankProducts(results: (CroProductResult & { unitsSold30d: number })[]) {
  return [...results].sort((a, b) => a.score - b.score || b.unitsSold30d - a.unitsSold30d);
}
