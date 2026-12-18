import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { authorizeStore } from "@/lib/competitors/access";
import { normalizeUrl } from "@/lib/competitors/links";

// Guarda (o borra) un anuncio de un competidor visto en una biblioteca pública. campaigns:manage.
const PLATFORMS = new Set(["meta", "tiktok", "google"]);
const FORMATS = new Set(["video", "imagen", "carrusel", "ugc"]);
const MAX_ADS = 500;

export async function POST(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.campaignsManage);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const competitorId = typeof input.competitorId === "string" ? input.competitorId : null;
  const hook = typeof input.hook === "string" ? input.hook.trim().slice(0, 600) : "";
  if (!competitorId || !hook) return NextResponse.json({ error: "Escribe el texto o la primera frase del anuncio" }, { status: 400 });
  const competitor = await prisma.competitor.findFirst({ where: { id: competitorId, storeId: storeId! }, select: { id: true } });
  if (!competitor) return NextResponse.json({ error: "Competidor no encontrado" }, { status: 404 });
  if ((await prisma.competitorAd.count({ where: { storeId: storeId! } })) >= MAX_ADS) return NextResponse.json({ error: `Máximo ${MAX_ADS} anuncios guardados` }, { status: 400 });

  const firstSeenRaw = typeof input.firstSeen === "string" ? input.firstSeen : "";
  const firstSeen = /^\d{4}-\d{2}-\d{2}$/.test(firstSeenRaw) ? new Date(`${firstSeenRaw}T00:00:00Z`) : null;
  if (firstSeen && firstSeen > new Date()) return NextResponse.json({ error: "La fecha no puede ser futura" }, { status: 400 });

  const ad = await prisma.competitorAd.create({
    data: {
      storeId: storeId!,
      competitorId,
      platform: typeof input.platform === "string" && PLATFORMS.has(input.platform) ? input.platform : "meta",
      adUrl: normalizeUrl(typeof input.adUrl === "string" ? input.adUrl : null),
      hook,
      offer: typeof input.offer === "string" ? input.offer.trim().slice(0, 200) || null : null,
      format: typeof input.format === "string" && FORMATS.has(input.format) ? input.format : null,
      firstSeen,
      notes: typeof input.notes === "string" ? input.notes.trim().slice(0, 1000) || null : null,
    },
    select: { id: true },
  });
  return NextResponse.json({ ok: true, id: ad.id });
}

export async function PATCH(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown; id?: unknown; stillRunning?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.campaignsManage);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (typeof input.id !== "string" || typeof input.stillRunning !== "boolean") return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
  const res = await prisma.competitorAd.updateMany({ where: { id: input.id, storeId: storeId! }, data: { stillRunning: input.stillRunning } });
  return NextResponse.json({ ok: res.count > 0 });
}

export async function DELETE(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown; id?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.campaignsManage);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (typeof input.id !== "string") return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
  const res = await prisma.competitorAd.deleteMany({ where: { id: input.id, storeId: storeId! } });
  return NextResponse.json({ ok: res.count > 0 });
}
