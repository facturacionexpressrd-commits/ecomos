import { ImageResponse } from "next/og";
import { describe, expect, it, vi } from "vitest";
import { AdImage } from "@/components/creative/AdImage";
import { AD_FORMATS, isAdFormat, loadPhoto, photoUrl } from "@/lib/content/ad-image";

const raw = (url: string) => ({ featuredMedia: { preview: { image: { url } } } });

describe("photoUrl", () => {
  it("solo acepta fotos del CDN de Shopify", () => {
    expect(photoUrl(raw("https://cdn.shopify.com/s/a.png?v=1"))).toBe("https://cdn.shopify.com/s/a.png?v=1&width=1400");
    for (const bad of ["http://cdn.shopify.com/a.png", "https://cdn.shopify.com.evil.com/a.png", "https://169.254.169.254/", "x"]) expect(photoUrl(raw(bad)), bad).toBeNull();
    expect(photoUrl(null)).toBeNull();
    expect(photoUrl({ featuredMedia: null })).toBeNull();
  });
});

it("loadPhoto descarta lo que el generador no puede leer", async () => {
  const reply = (type: string) => vi.fn().mockResolvedValue(new Response(new Uint8Array([1]), { headers: { "content-type": type } }));
  expect(await loadPhoto("https://cdn.shopify.com/a", reply("image/png"))).toBe("data:image/png;base64,AQ==");
  expect(await loadPhoto("https://cdn.shopify.com/a", reply("image/webp"))).toBeNull();
});

it("no acepta como formato una propiedad heredada", () => {
  expect(isAdFormat("story")).toBe(true);
  expect(isAdFormat("toString")).toBe(false);
});

it("dibuja un PNG de la medida pedida", async () => {
  const pixel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const size = AD_FORMATS.square;
  const png = Buffer.from(await new ImageResponse(AdImage({ photo: pixel, ...size, hook: "Señal: “hola”", cta: "Comprar", store: "Tienda" }), size).arrayBuffer());
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1080]);
});
