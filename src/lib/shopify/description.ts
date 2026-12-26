import { plainText } from "@/lib/cro/checks";

/** Texto de la descripción de Shopify guardada en Product.raw (viene como descriptionHtml). */
export function productDescription(raw: unknown, max = 4000): string {
  const html = raw && typeof raw === "object" ? (raw as { descriptionHtml?: unknown }).descriptionHtml : null;
  return typeof html === "string" ? plainText(html).slice(0, max) : "";
}
