import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createClient } from "@/lib/supabase/server";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { reportError } from "@/lib/alerts";
import { parseCap } from "@/lib/risk/spend-cap";

// Fija o quita el límite diario de pauta (Spend Guard) de una tienda. Requiere campaigns:manage:
// es una decisión sobre cuánto gastar en anuncios.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { storeId?: unknown; cap?: unknown };
  const storeId = typeof body.storeId === "string" ? body.storeId : null;
  if (!storeId) return NextResponse.json({ error: "Falta la tienda." }, { status: 400 });

  const grants = await loadStoreAccessGrants(user.id);
  if (!hasCapability(grants, storeId, CAPABILITIES.campaignsManage)) {
    return NextResponse.json({ error: "No tienes permiso para cambiar el límite de pauta." }, { status: 403 });
  }

  const parsed = parseCap(body.cap);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const store = await prisma.store.update({
      where: { id: storeId },
      data: { dailyAdSpendCap: parsed.cap },
      select: { organizationId: true },
    });
    await prisma.auditLog.create({
      data: {
        organizationId: store.organizationId,
        userId: user.id,
        storeId,
        action: "risk.spend_cap_updated",
        metadata: { cap: parsed.cap },
      },
    });
    return NextResponse.json({ cap: parsed.cap });
  } catch (error) {
    await reportError(error, { where: "Spend cap update" });
    return NextResponse.json({ error: "No se pudo guardar el límite." }, { status: 500 });
  }
}
