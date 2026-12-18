// Enlaces a las bibliotecas públicas de anuncios y cálculos simples sobre anuncios guardados.
// La API de la Biblioteca de anuncios de Meta solo devuelve anuncios comerciales entregados en la UE
// (y los políticos): para tiendas de RD/EE. UU. no sirve, así que EcomOS abre la biblioteca pública
// y el equipo guarda lo que ve. Puro; probado en tests/competitors.test.ts.

/** Normaliza una URL escrita a mano ("tienda.com" → "https://tienda.com"); null si no es http(s). */
export function normalizeUrl(input: string | null | undefined): string | null {
  const raw = (input ?? "").trim();
  if (!raw) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function metaAdLibraryUrl(query: string, country = "ALL"): string {
  const p = new URLSearchParams({ active_status: "active", ad_type: "all", country, q: query, search_type: "keyword_unordered", media_type: "all" });
  return `https://www.facebook.com/ads/library/?${p.toString()}`;
}

export function googleTransparencyUrl(domain: string): string {
  return `https://adstransparency.google.com/?region=anywhere&domain=${encodeURIComponent(domain)}`;
}

export const TIKTOK_TOP_ADS_URL = "https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/es";

/** Días que lleva activo un anuncio (desde "activo desde" hasta hoy). Un anuncio que sigue corriendo >30 días suele ser ganador. */
export function daysRunning(firstSeen: Date | null, now: Date = new Date()): number | null {
  if (!firstSeen) return null;
  return Math.max(0, Math.floor((now.getTime() - firstSeen.getTime()) / 86_400_000));
}

export const ANGLES = ["dolor/problema", "antes y después", "prueba social", "escepticismo roto", "oferta/descuento", "urgencia/escasez", "regalo", "comparación", "demostración", "estilo de vida"] as const;

export function buildAnglePrompt(ads: { id: string; hook: string; offer: string | null; format: string | null }[]): string {
  return `Clasifica el ángulo de venta de cada anuncio. Ángulos permitidos: ${ANGLES.join(", ")}.
Devuelve SOLO JSON: {"angles": [{"id": "...", "angle": "..."}]}. Usa exactamente uno de los ángulos permitidos.

${ads.map((a) => `id=${a.id} | hook: ${a.hook.slice(0, 300)}${a.offer ? ` | oferta: ${a.offer.slice(0, 100)}` : ""}${a.format ? ` | formato: ${a.format}` : ""}`).join("\n")}`;
}

/** Lee {"angles":[{id,angle}]} y descarta ids desconocidos y ángulos fuera de la lista. */
export function parseAngles(text: string, ids: Set<string>): Map<string, string> {
  const out = new Map<string, string>();
  const s = text.indexOf("{");
  const e = text.lastIndexOf("}");
  if (s < 0 || e <= s) return out;
  try {
    const o = JSON.parse(text.slice(s, e + 1)) as { angles?: { id?: unknown; angle?: unknown }[] };
    for (const a of o.angles ?? []) {
      if (typeof a.id === "string" && ids.has(a.id) && typeof a.angle === "string" && (ANGLES as readonly string[]).includes(a.angle)) out.set(a.id, a.angle);
    }
  } catch {
    /* respuesta no válida: no se clasifica nada */
  }
  return out;
}
