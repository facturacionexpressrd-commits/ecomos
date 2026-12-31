import { ImageResponse } from "next/og";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { authorizeStore } from "@/lib/competitors/access";
import { AD_FORMATS, isAdFormat, loadPhoto, photoUrl } from "@/lib/content/ad-image";
import { AdImage } from "@/components/creative/AdImage";
import { reportError } from "@/lib/alerts";
import { getT } from "@/lib/i18n/server";

export const maxDuration = 30;

// Ad Creative Agent: arma la imagen del anuncio con la foto real del producto y el texto de una idea.
// No inventa fotos ni publica nada: devuelve un PNG para descargar.
export async function GET(req: NextRequest) {
  const t = await getT();
  const q = req.nextUrl.searchParams;
  const storeId = q.get("storeId");
  const ideaId = q.get("ideaId");
  const format = q.get("format");
  const auth = await authorizeStore(storeId, CAPABILITIES.storeRead);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!storeId || !ideaId || !isAdFormat(format)) return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });

  const idea = await prisma.creativeIdea.findFirst({
    where: { id: ideaId, storeId },
    select: { headlineHook: true, headlineCta: true, product: { select: { raw: true } }, store: { select: { name: true } } },
  });
  if (!idea) return NextResponse.json({ error: "Not found" }, { status: 404 });

  try {
    const url = photoUrl(idea.product.raw);
    const photo = url ? await loadPhoto(url) : null;
    if (!photo) return NextResponse.json({ error: t("studio.noPhoto") }, { status: 422 });
    const size = AD_FORMATS[format];
    const ad = AdImage({ photo, ...size, hook: idea.headlineHook.slice(0, 160), cta: idea.headlineCta.slice(0, 32), store: idea.store.name });
    // Se arma completa antes de responder: así un error de dibujo llega como error y no como PNG vacío.
    const png = await new ImageResponse(ad, size).arrayBuffer();
    return new Response(png, {
      headers: { "Content-Type": "image/png", "Content-Disposition": `attachment; filename="ad-${format}-${ideaId}.png"`, "Cache-Control": "private, max-age=300" },
    });
  } catch (err) {
    await reportError(err, { where: "creative.image", storeId });
    return NextResponse.json({ error: t("studio.imageFail") }, { status: 502 });
  }
}
