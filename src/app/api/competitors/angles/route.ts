import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { authorizeStore } from "@/lib/competitors/access";
import { buildAnglePrompt, parseAngles } from "@/lib/competitors/links";
import { callClaude } from "@/lib/voice/analyze";
import { reportError } from "@/lib/alerts";

// Clasifica con Claude el ángulo de venta de los anuncios guardados que aún no lo tienen (hasta 40
// por vez). Solo va el texto del anuncio. ai:generate.
export async function POST(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.aiGenerate);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const ads = await prisma.competitorAd.findMany({ where: { storeId: storeId!, angle: null }, take: 40, select: { id: true, hook: true, offer: true, format: true } });
  if (!ads.length) return NextResponse.json({ ok: true, classified: 0 });
  try {
    const angles = parseAngles(await callClaude(buildAnglePrompt(ads)), new Set(ads.map((a) => a.id)));
    await prisma.$transaction(Array.from(angles.entries()).map(([id, angle]) => prisma.competitorAd.updateMany({ where: { id, storeId: storeId! }, data: { angle } })));
    return NextResponse.json({ ok: true, classified: angles.size });
  } catch (err) {
    await reportError(err, { where: "competitors.angles", storeId: storeId ?? undefined });
    return NextResponse.json({ error: "No se pudo clasificar ahora" }, { status: 502 });
  }
}
