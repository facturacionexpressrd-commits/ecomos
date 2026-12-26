import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { productDescription } from "@/lib/shopify/description";
import { backedIdeas, buildCreativePrompt, type CreativeBrief } from "@/lib/ai/creative-brief";
import type { VoiceInsightData } from "@/lib/voice/analyze";
import { getLocale, getT } from "@/lib/i18n/server";
import { REPLY_LANGUAGE } from "@/lib/i18n";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { aiQuotaExceeded } from "@/lib/limits";
import { ClaudeCreativeProvider } from "@/lib/ai/providers/claude-creative";
import { NextRequest, NextResponse } from "next/server";
import { reportError } from "@/lib/alerts";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { storeId, productId, targetAudience } = await req.json();

  // Verify user has access
  const grants = await loadStoreAccessGrants(user.id);
  if (!hasCapability(grants, storeId, CAPABILITIES.aiGenerate)) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  const limited = await aiQuotaExceeded("ideas", storeId);
  if (limited) {
    return NextResponse.json(
      { error: "AI generation limit reached. Try again later." },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds) } }
    );
  }

  try {
    const [product, insight] = await Promise.all([
      prisma.product.findFirst({
        where: { storeId, id: productId },
        select: {
          title: true,
          raw: true,
          variants: { take: 30, select: { price: true } },
          reviews: { where: { storeId }, orderBy: { createdAt: "desc" }, take: 20, select: { rating: true, body: true } },
        },
      }),
      prisma.voiceInsight.findFirst({ where: { storeId }, orderBy: { createdAt: "desc" }, select: { data: true } }),
    ]);

    if (!product) {
      return NextResponse.json(
        { error: "Product not found" },
        { status: 404 }
      );
    }

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "AI service not configured" },
        { status: 500 }
      );
    }

    const provider = new ClaudeCreativeProvider(apiKey);
    const voice = insight?.data as Partial<VoiceInsightData> | undefined;
    const prices = product.variants.flatMap((v) => (v.price ? [v.price.toNumber()] : []));
    const [min, max] = [Math.min(...prices), Math.max(...prices)];
    const brief: CreativeBrief = {
      title: product.title,
      description: productDescription(product.raw),
      price: prices.length ? (min === max ? String(min) : `${min} - ${max}`) : null,
      audience: typeof targetAudience === "string" && targetAudience.trim() ? targetAudience.trim().slice(0, 300) : null,
      reviews: product.reviews,
      praise: (voice?.praise ?? []).map((x) => x.theme),
      complaints: (voice?.complaints ?? []).map((x) => x.theme),
    };
    const concepts = backedIdeas(await provider.generateConcepts(buildCreativePrompt(brief, REPLY_LANGUAGE[await getLocale()])), brief);
    if (concepts.length === 0) return NextResponse.json({ error: (await getT())("gen.rejected") }, { status: 502 });

    // Save creative ideas and assets
    const savedIdeas = await Promise.all(
      concepts.map((concept) =>
        prisma.creativeIdea.create({
          data: {
            storeId,
            productId,
            headlineText: concept.headline.text,
            headlineHook: concept.headline.hook,
            headlineCta: concept.headline.cta,
            imageConceptText: concept.concepts.image,
            videoConceptText: concept.concepts.video,
            targetAudience: concept.targetAudience,
            emotionalApeals: concept.emotionalApeals,
            aiProvider: "claude",
          },
          include: {
            creatives: true,
          },
        })
      )
    );

    return NextResponse.json({ ideas: savedIdeas }, { status: 200 });
  } catch (error) {
    await reportError(error, { where: "Creative generation error" });
    return NextResponse.json(
      { error: "Generation failed" },
      { status: 500 }
    );
  }
}
