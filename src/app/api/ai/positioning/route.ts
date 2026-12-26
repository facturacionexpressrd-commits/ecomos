import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { authorizeStore } from "@/lib/competitors/access";
import { callClaude } from "@/lib/voice/analyze";
import { plainText } from "@/lib/cro/checks";
import { buildPositioningPrompt, parsePositioning } from "@/lib/positioning/positioning";
import { POSITIONING_AUDIT_ACTION, positioningQuotaExceeded } from "@/lib/limits";
import { reportError } from "@/lib/alerts";
import { getLocale, getT } from "@/lib/i18n/server";
import { REPLY_LANGUAGE } from "@/lib/i18n";

export const maxDuration = 60;

// Positioning Agent: una llamada a Claude por producto, a pedido. Guarda la propuesta en AuditLog; no
// cambia la tienda. ai:generate.
export async function POST(req: NextRequest) {
  const t = await getT();
  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown; productId?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.aiGenerate);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!storeId || typeof input.productId !== "string") return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: t("pos.noKey") }, { status: 503 });

  const [product, ads, store] = await Promise.all([
    prisma.product.findFirst({
      where: { id: input.productId, storeId },
      select: {
        id: true,
        title: true,
        raw: true,
        variants: { take: 30, select: { title: true, price: true } },
        reviews: { orderBy: { createdAt: "desc" }, take: 20, select: { body: true } },
      },
    }),
    prisma.competitorAd.findMany({ where: { storeId, angle: { not: null } }, distinct: ["angle"], take: 10, select: { angle: true } }),
    prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { organizationId: true } }),
  ]);
  if (!product) return NextResponse.json({ error: t("pos.notFound") }, { status: 404 });

  const quota = await positioningQuotaExceeded(storeId);
  if (quota) {
    return NextResponse.json({ error: t("pos.quota") }, { status: 429, headers: { "Retry-After": String(quota.retryAfterSeconds) } });
  }

  const raw = (product.raw ?? {}) as { descriptionHtml?: unknown };
  const prices = product.variants.flatMap((v) => (v.price ? [v.price.toNumber()] : []));
  const [min, max] = [Math.min(...prices), Math.max(...prices)];
  const material = {
    title: product.title,
    description: typeof raw.descriptionHtml === "string" ? plainText(raw.descriptionHtml).slice(0, 4000) : "",
    price: prices.length ? (min === max ? String(min) : `${min} - ${max}`) : null,
    variants: product.variants.flatMap((v) => (v.title && v.title !== "Default Title" ? [v.title] : [])),
    reviews: product.reviews.map((r) => r.body.replace(/\s+/g, " ").slice(0, 400)),
    competitorAngles: ads.flatMap((a) => (a.angle ? [a.angle] : [])),
  };

  try {
    // La fila se crea antes de llamar: así un intento fallido también cuenta para la cuota.
    const base = { productId: product.id, productTitle: product.title };
    const row = await prisma.auditLog.create({
      data: { organizationId: store.organizationId, userId: auth.user.id, storeId, action: POSITIONING_AUDIT_ACTION, metadata: base },
      select: { id: true },
    });
    const result = parsePositioning(await callClaude(buildPositioningPrompt(material, REPLY_LANGUAGE[await getLocale()])), material);
    if (!result) return NextResponse.json({ error: t("pos.rejected") }, { status: 502 });
    await prisma.auditLog.update({ where: { id: row.id }, data: { metadata: { ...base, result } } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    await reportError(err, { where: "ai.positioning", storeId });
    return NextResponse.json({ error: t("pos.fail") }, { status: 502 });
  }
}
