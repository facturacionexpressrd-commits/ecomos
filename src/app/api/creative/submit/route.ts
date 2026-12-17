import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { reportError } from "@/lib/alerts";

// Envía una idea creativa (CreativeIdea) a la cola de aprobación como ApprovalAction
// "creative_approval". No hay ejecutor para ese tipo: aprobar solo registra la luz verde, no
// publica nada en Meta. Lo dispara una persona desde el Estudio Creativo, nunca un agente solo.

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { storeId?: unknown; ideaId?: unknown };
  const storeId = typeof body.storeId === "string" ? body.storeId : null;
  const ideaId = typeof body.ideaId === "string" ? body.ideaId : null;
  if (!storeId || !ideaId) return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });

  const grants = await loadStoreAccessGrants(user.id);
  if (!hasCapability(grants, storeId, CAPABILITIES.aiGenerate)) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  try {
    const idea = await prisma.creativeIdea.findFirst({
      where: { id: ideaId, storeId },
      select: {
        id: true,
        productId: true,
        headlineText: true,
        headlineHook: true,
        imageConceptText: true,
        videoConceptText: true,
        targetAudience: true,
        product: { select: { title: true } },
      },
    });
    if (!idea) return NextResponse.json({ error: "Idea not found" }, { status: 404 });

    const existing = await prisma.approvalAction.findFirst({
      where: { storeId, actionType: "creative_approval", data: { path: ["ideaId"], equals: ideaId } },
      select: { id: true, status: true },
    });
    if (existing) {
      return NextResponse.json({ error: "Ya está en la cola de aprobación", approvalId: existing.id }, { status: 409 });
    }

    const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { organizationId: true } });

    const approval = await prisma.approvalAction.create({
      data: {
        storeId,
        actionType: "creative_approval",
        title: `Creativo · ${idea.product.title}: “${idea.headlineText}”`.slice(0, 200),
        description: `Hook: ${idea.headlineHook}. Video: ${idea.videoConceptText}`.slice(0, 600),
        data: { ideaId: idea.id, productId: idea.productId },
        priority: "medium",
        // Sin puntuación para este tipo: es una propuesta para tu criterio, no un pronóstico.
        // La UI no muestra confianza en creative_approval.
        confidenceScore: 0,
        reasoning: "Concepto escrito por IA (Claude) a partir del título y la descripción del producto. Aún no se ha probado con anuncios.",
        executiveExplanation: `Hook: ${idea.headlineHook}\nImagen: ${idea.imageConceptText}\nVideo: ${idea.videoConceptText}\nPúblico: ${idea.targetAudience}`,
        createdBy: `user:${user.id}`,
      },
      select: { id: true },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: store.organizationId,
        userId: user.id,
        storeId,
        action: "creative.submitted",
        metadata: { ideaId: idea.id, approvalId: approval.id },
      },
    });

    return NextResponse.json({ approvalId: approval.id }, { status: 201 });
  } catch (error) {
    await reportError(error, { where: "Creative submit error" });
    return NextResponse.json({ error: "Submit failed" }, { status: 500 });
  }
}
