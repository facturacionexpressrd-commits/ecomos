import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { authorizeStore } from "@/lib/competitors/access";
import { reportError } from "@/lib/alerts";
import { getT } from "@/lib/i18n/server";
import { landedCost, parseArrivals, statusAfter } from "@/lib/purchasing/purchases";

class Conflict extends Error {}

// Registra lo que llegó de una compra, o la cancela. No cambia el inventario de Shopify (EcomOS solo
// lo lee). El costo de la variante cambia solo si la persona lo pide: afecta la utilidad ya mostrada.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getT();
  const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const storeId = typeof raw.storeId === "string" ? raw.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.productsManage);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const po = await prisma.purchaseOrder.findFirst({
    where: { id, storeId: storeId! },
    select: { id: true, number: true, shippingCost: true, items: { select: { id: true, variantId: true, quantity: true, unitCost: true } }, store: { select: { organizationId: true } } },
  });
  if (!po) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const log = (action: string, metadata: Record<string, string | number | boolean>) => ({
    data: { organizationId: po.store.organizationId, storeId: storeId!, userId: auth.user.id, action, metadata },
  });

  if (raw.action === "cancel") {
    // Solo si no ha llegado nada: lo recibido ya está en la tienda.
    const res = await prisma.purchaseOrder.updateMany({ where: { id: po.id, storeId: storeId!, status: "ordered" }, data: { status: "cancelled" } });
    if (res.count === 0) return NextResponse.json({ error: t("buy.err.cancel") }, { status: 409 });
    await prisma.auditLog.create(log("purchase.cancelled", { number: po.number }));
    return NextResponse.json({ ok: true });
  }
  if (raw.action !== "receive") return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });

  const arrivals = parseArrivals(raw.items);
  if (!arrivals || arrivals.some((a) => !po.items.some((i) => i.id === a.itemId))) return NextResponse.json({ error: t("buy.err.arrivals") }, { status: 400 });
  const updateCosts = raw.updateCosts === true;
  const units = po.items.reduce((s, i) => s + i.quantity, 0);

  try {
    const status = await prisma.$transaction(async (tx) => {
      // Bloquea la compra: dos recepciones a la vez se hacen una detrás de la otra.
      const open = await tx.purchaseOrder.updateMany({ where: { id: po.id, status: { in: ["ordered", "partial"] } }, data: { updatedAt: new Date() } });
      if (open.count === 0) throw new Conflict();
      let costs = 0;
      for (const a of arrivals) {
        const item = po.items.find((i) => i.id === a.itemId)!;
        // Nunca más de lo que falta: un doble clic no recibe dos veces.
        const res = await tx.purchaseOrderItem.updateMany({
          where: { id: item.id, purchaseOrderId: po.id, received: { lte: item.quantity - a.quantity } },
          data: { received: { increment: a.quantity } },
        });
        if (res.count === 0) throw new Conflict();
        if (updateCosts && item.variantId) {
          const cost = landedCost(item.unitCost.toNumber(), po.shippingCost.toNumber(), units);
          costs += (await tx.productVariant.updateMany({ where: { id: item.variantId, storeId: storeId! }, data: { cost } })).count;
        }
      }
      const now = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: po.id }, select: { quantity: true, received: true } });
      const next = statusAfter(now);
      await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: next, ...(next === "received" ? { receivedAt: new Date() } : {}) } });
      await tx.auditLog.create(log("purchase.received", { number: po.number, units: arrivals.reduce((s, a) => s + a.quantity, 0) }));
      if (costs > 0) await tx.auditLog.create(log("variant_cost_updated", { count: costs, bulk: true, purchase: po.number }));
      return next;
    });
    return NextResponse.json({ ok: true, status });
  } catch (err) {
    if (err instanceof Conflict) return NextResponse.json({ error: t("buy.err.conflict") }, { status: 409 });
    await reportError(err, { where: "purchasing.receive", storeId: storeId! });
    return NextResponse.json({ error: t("buy.err.fail") }, { status: 500 });
  }
}
