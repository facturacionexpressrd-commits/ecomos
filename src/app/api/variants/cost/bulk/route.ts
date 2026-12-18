import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createClient } from "@/lib/supabase/server";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { reportError } from "@/lib/alerts";
import { parseCostUpdates } from "@/lib/variant-costs";

// Guarda muchos costos de una vez (editor de /dashboard/products/costos). Solo toca variantes de la
// tienda pedida, y solo si el usuario tiene products:manage en ella.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { storeId?: unknown; items?: unknown };
  const storeId = typeof body.storeId === "string" ? body.storeId : null;
  if (!storeId) return NextResponse.json({ error: "Falta la tienda." }, { status: 400 });

  const grants = await loadStoreAccessGrants(user.id);
  if (!hasCapability(grants, storeId, CAPABILITIES.productsManage)) {
    return NextResponse.json({ error: "No tienes permiso para editar costos en esta tienda." }, { status: 403 });
  }

  const parsed = parseCostUpdates(body.items);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const owned = await prisma.productVariant.findMany({
      where: { storeId, id: { in: parsed.updates.map((u) => u.variantId) } },
      select: { id: true },
    });
    const ownedIds = new Set(owned.map((v) => v.id));
    const updates = parsed.updates.filter((u) => ownedIds.has(u.variantId));
    if (updates.length === 0) return NextResponse.json({ error: "Ninguna variante es de esta tienda." }, { status: 404 });

    await prisma.$transaction(
      updates.map((u) => prisma.productVariant.update({ where: { id: u.variantId }, data: { cost: u.cost } }))
    );

    const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { organizationId: true } });
    await prisma.auditLog.create({
      data: {
        organizationId: store.organizationId,
        userId: user.id,
        storeId,
        action: "variant_cost_updated",
        metadata: { count: updates.length, bulk: true },
      },
    });

    return NextResponse.json({ saved: updates.length });
  } catch (error) {
    await reportError(error, { where: "Bulk cost update" });
    return NextResponse.json({ error: "No se pudieron guardar los costos." }, { status: 500 });
  }
}
