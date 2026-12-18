import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createClient } from "@/lib/supabase/server";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { reportError } from "@/lib/alerts";
import { buildVoicePrompt, callClaude, parseInsight, verifyInsight, type VoiceSource } from "@/lib/voice/analyze";

// Analiza con Claude las reseñas y los mensajes de soporte recientes de la tienda. Solo el texto va
// a Claude: ni correos ni nombres. Máximo un análisis cada 10 minutos por tienda. ai:generate.

const MAX_SOURCES = 200;

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  if (!storeId) return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
  const grants = await loadStoreAccessGrants(user.id);
  if (!hasCapability(grants, storeId, CAPABILITIES.aiGenerate)) return NextResponse.json({ error: "Access denied" }, { status: 403 });

  const last = await prisma.voiceInsight.findFirst({ where: { storeId }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  if (last && Date.now() - last.createdAt.getTime() < 10 * 60_000) {
    return NextResponse.json({ error: "Ya se analizó hace poco. Espera unos minutos." }, { status: 429 });
  }

  const since = new Date(Date.now() - 180 * 86_400_000);
  const [store, reviews, messages] = await Promise.all([
    prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { name: true, organizationId: true } }),
    prisma.customerReview.findMany({ where: { storeId }, orderBy: [{ reviewedAt: "desc" }, { createdAt: "desc" }], take: 150, select: { body: true, rating: true } }),
    prisma.supportMessage.findMany({
      where: { storeId, direction: "inbound", createdAt: { gte: since }, ticket: { channel: { in: ["email", "whatsapp"] } } },
      orderBy: { createdAt: "desc" },
      take: 80,
      select: { body: true },
    }),
  ]);

  const sources: VoiceSource[] = [
    ...reviews.map((r) => ({ kind: "reseña" as const, rating: r.rating, text: r.body })),
    ...messages.map((m) => ({ kind: "soporte" as const, rating: null, text: m.body })),
  ].slice(0, MAX_SOURCES);
  if (sources.length < 3) return NextResponse.json({ error: "Hacen falta al menos 3 reseñas o mensajes de clientes para analizar" }, { status: 400 });

  try {
    const parsed = parseInsight(await callClaude(buildVoicePrompt(store.name, sources)));
    if (!parsed) return NextResponse.json({ error: "La IA no devolvió un análisis válido. Intenta de nuevo." }, { status: 502 });
    const data = verifyInsight(parsed, sources);
    await prisma.$transaction([
      prisma.voiceInsight.create({
        data: { storeId, data, reviewCount: Math.min(reviews.length, sources.length), messageCount: Math.max(0, sources.length - reviews.length), createdBy: user.id },
      }),
      prisma.auditLog.create({ data: { organizationId: store.organizationId, storeId, userId: user.id, action: "voice.analyzed", metadata: { sources: sources.length } } }),
    ]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    await reportError(err, { where: "voice.analyze", storeId });
    return NextResponse.json({ error: "No se pudo analizar ahora" }, { status: 502 });
  }
}
