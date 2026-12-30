// Ad Creative Agent: medidas y foto para armar el anuncio. Puro salvo loadPhoto; probado en
// tests/ad-image.test.ts.

export const AD_FORMATS = {
  square: { width: 1080, height: 1080 },
  portrait: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
} as const;
export type AdFormat = keyof typeof AD_FORMATS;
export const isAdFormat = (v: unknown): v is AdFormat => typeof v === "string" && Object.hasOwn(AD_FORMATS, v);

/** La foto principal guardada en Product.raw, solo si vive en el CDN de Shopify; null si no hay. */
export function photoUrl(raw: unknown): string | null {
  const url = (raw as { featuredMedia?: { preview?: { image?: { url?: unknown } | null } | null } | null } | null)?.featuredMedia?.preview?.image?.url;
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.hostname !== "cdn.shopify.com") return null;
    u.searchParams.set("width", "1400");
    return u.toString();
  } catch {
    return null;
  }
}

/** Letra más chica cuanto más largo el gancho, para que siempre quepa. */
export const hookSize = (text: string): number => (text.length <= 40 ? 84 : text.length <= 80 ? 66 : 52);

const MAX_PHOTO_BYTES = 8_000_000;

/** Descarga la foto como data URL. El generador de imágenes solo lee PNG y JPEG. */
export async function loadPhoto(url: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const res = await fetchImpl(url, { headers: { Accept: "image/jpeg,image/png" }, redirect: "error", signal: AbortSignal.timeout(10_000) });
  const type = res.headers.get("content-type")?.split(";")[0] ?? "";
  if (!res.ok || !["image/jpeg", "image/png"].includes(type)) return null;
  const bytes = Buffer.from(await res.arrayBuffer());
  return bytes.length <= MAX_PHOTO_BYTES ? `data:${type};base64,${bytes.toString("base64")}` : null;
}
