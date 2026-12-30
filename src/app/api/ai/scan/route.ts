import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { authorizeStore } from "@/lib/competitors/access";
import { askClaudeWeb } from "@/lib/ai/ask";
import { buildCompetitorPrompt, buildTrendsPrompt, MAX_SEARCHES, parseFindings } from "@/lib/scan/scan";
import { auditQuotaExceeded, SCAN_AUDIT_ACTION, SCAN_LIMITS } from "@/lib/limits";
import { dayKey } from "@/lib/day";
import { reportError } from "@/lib/alerts";
import { getLocale, getT } from "@/lib/i18n/server";
import { REPLY_LANGUAGE } from "@/lib/i18n";

export const maxDuration = 180;

// Trend Agent (sin competitorId) y Competitor Agent (con él): búsqueda web a pedido, nunca sola.
// Guarda los hallazgos con su fuente en AuditLog. ai:generate.
export async function POST(req: NextRequest) {
  const t = await getT();
  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown; competitorId?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.aiGenerate);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!storeId || (input.competitorId !== undefined && typeof input.competitorId !== "string")) return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: t("pos.noKey") }, { status: 503 });

  const [store, products, competitor] = await Promise.all([
    prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { organizationId: true } }),
    prisma.product.findMany({ where: { storeId, status: "ACTIVE" }, orderBy: { title: "asc" }, take: 20, select: { title: true } }),
    input.competitorId ? prisma.competitor.findFirst({ where: { id: input.competitorId, storeId }, select: { id: true, name: true, website: true } }) : null,
  ]);
  if (input.competitorId !== undefined && !competitor) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!competitor && products.length === 0) return NextResponse.json({ error: t("scan.needProducts") }, { status: 400 });

  const quota = await auditQuotaExceeded(SCAN_AUDIT_ACTION, SCAN_LIMITS, storeId);
  if (quota) return NextResponse.json({ error: t("scan.quota") }, { status: 429, headers: { "Retry-After": String(quota.retryAfterSeconds) } });

  const common = { products: products.map((p) => p.title), today: dayKey(new Date()), language: REPLY_LANGUAGE[await getLocale()] };
  const prompt = competitor ? buildCompetitorPrompt({ ...common, name: competitor.name, website: competitor.website }) : buildTrendsPrompt(common);
  try {
    const base = competitor ? { kind: "competitor", competitorId: competitor.id, competitor: competitor.name } : { kind: "trends" };
    const row = await prisma.auditLog.create({
      data: { organizationId: store.organizationId, userId: auth.user.id, storeId, action: SCAN_AUDIT_ACTION, metadata: base },
      select: { id: true },
    });
    const { text, sources } = await askClaudeWeb({ apiKey, prompt, maxTokens: 4000, maxSearches: MAX_SEARCHES });
    const findings = parseFindings(text, sources);
    if (!findings) return NextResponse.json({ error: t("scan.fail") }, { status: 502 });
    await prisma.auditLog.update({ where: { id: row.id }, data: { metadata: { ...base, findings } } });
    return NextResponse.json({ ok: true, count: findings.length });
  } catch (err) {
    await reportError(err, { where: "ai.scan", storeId });
    return NextResponse.json({ error: t("scan.fail") }, { status: 502 });
  }
}
