import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { authorizeStore } from "@/lib/competitors/access";
import { callClaude } from "@/lib/voice/analyze";
import { plainText } from "@/lib/cro/checks";
import { buildDraftPrompt, isDraftKind, parseDraft } from "@/lib/content/drafts";
import { readSaved } from "@/lib/positioning/positioning";
import { auditQuotaExceeded, DRAFT_AUDIT_ACTION, DRAFT_LIMITS, POSITIONING_AUDIT_ACTION } from "@/lib/limits";
import { reportError } from "@/lib/alerts";
import { getLocale, getT } from "@/lib/i18n/server";
import { REPLY_LANGUAGE } from "@/lib/i18n";

export const maxDuration = 60;

// Social, Email y UGC Agent: un borrador por producto, a pedido. Se guarda en AuditLog; no publica ni
// envía nada. ai:generate.
export async function POST(req: NextRequest) {
  const t = await getT();
  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown; productId?: unknown; kind?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.aiGenerate);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const kind = input.kind;
  if (!storeId || typeof input.productId !== "string" || !isDraftKind(kind)) return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: t("pos.noKey") }, { status: 503 });

  const [product, store, positions] = await Promise.all([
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
    prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { organizationId: true, name: true } }),
    prisma.auditLog.findMany({
      where: { storeId, action: POSITIONING_AUDIT_ACTION, metadata: { path: ["productId"], equals: input.productId } },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { metadata: true },
    }),
  ]);
  if (!product) return NextResponse.json({ error: t("pos.notFound") }, { status: 404 });

  const quota = await auditQuotaExceeded(DRAFT_AUDIT_ACTION, DRAFT_LIMITS, storeId);
  if (quota) return NextResponse.json({ error: t("pos.quota") }, { status: 429, headers: { "Retry-After": String(quota.retryAfterSeconds) } });

  const raw = (product.raw ?? {}) as { descriptionHtml?: unknown };
  const prices = product.variants.flatMap((v) => (v.price ? [v.price.toNumber()] : []));
  const [min, max] = [Math.min(...prices), Math.max(...prices)];
  const material = {
    store: store.name,
    title: product.title,
    description: typeof raw.descriptionHtml === "string" ? plainText(raw.descriptionHtml).slice(0, 4000) : "",
    price: prices.length ? (min === max ? String(min) : `${min} - ${max}`) : null,
    variants: product.variants.flatMap((v) => (v.title && v.title !== "Default Title" ? [v.title] : [])),
    reviews: product.reviews.map((r) => r.body.replace(/\s+/g, " ").slice(0, 400)),
    message: positions.map((p) => readSaved(p.metadata)).find((p) => p)?.result.message ?? null,
  };

  try {
    // La fila se crea antes de llamar: así un intento fallido también cuenta para la cuota.
    const base = { kind, productId: product.id, productTitle: product.title };
    const row = await prisma.auditLog.create({
      data: { organizationId: store.organizationId, userId: auth.user.id, storeId, action: DRAFT_AUDIT_ACTION, metadata: base },
      select: { id: true },
    });
    const parsed = parseDraft(kind, await callClaude(buildDraftPrompt(kind, material, REPLY_LANGUAGE[await getLocale()])), material);
    if ("rejected" in parsed) {
      // El motivo queda guardado: sin él, un rechazo repetido no se puede diagnosticar.
      await prisma.auditLog.update({ where: { id: row.id }, data: { metadata: { ...base, rejected: parsed.rejected } } });
      return NextResponse.json({ error: t(parsed.rejected === "unbacked" ? "pos.rejected" : "content.fail") }, { status: 502 });
    }
    await prisma.auditLog.update({ where: { id: row.id }, data: { metadata: { ...base, result: parsed.draft.result } } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    await reportError(err, { where: "ai.drafts", storeId });
    return NextResponse.json({ error: t("content.fail") }, { status: 502 });
  }
}
