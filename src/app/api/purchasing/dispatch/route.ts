import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { authorizeStore } from "@/lib/competitors/access";

// Marca órdenes como enviadas o entregadas por la tienda, o lo deshace. Es un registro interno: no
// cambia Shopify ni avisa al cliente. store:sync, igual que enviar a CJ.
const MAX = 200;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);

async function read(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.storeSync);
  if ("error" in auth) return { fail: NextResponse.json({ error: auth.error }, { status: auth.status }) };
  const ids = Array.isArray(input.orderIds) ? Array.from(new Set(input.orderIds.filter((x): x is string => typeof x === "string"))) : [];
  if (ids.length === 0 || ids.length > MAX) return { fail: NextResponse.json({ error: "Invalid parameters" }, { status: 400 }) };
  // Solo órdenes de esta tienda.
  const orders = await prisma.order.findMany({ where: { storeId: storeId!, id: { in: ids } }, select: { id: true } });
  return { input, storeId: storeId!, user: auth.user, orderIds: orders.map((o) => o.id) };
}

export async function POST(req: NextRequest) {
  const r = await read(req);
  if ("fail" in r) return r.fail;
  const store = await prisma.store.findUniqueOrThrow({ where: { id: r.storeId }, select: { organizationId: true } });
  // El rastreo es de un solo paquete: no se copia a varias órdenes.
  const single = r.orderIds.length === 1;
  const res = await prisma.orderDispatch.createMany({
    data: r.orderIds.map((orderId) => ({
      storeId: r.storeId,
      orderId,
      createdBy: r.user.id,
      carrier: single ? text(r.input.carrier, 60) : null,
      trackingNumber: single ? text(r.input.trackingNumber, 100) : null,
    })),
    skipDuplicates: true,
  });
  if (res.count > 0) {
    await prisma.auditLog.create({ data: { organizationId: store.organizationId, storeId: r.storeId, userId: r.user.id, action: "order.dispatched", metadata: { count: res.count } } });
  }
  return NextResponse.json({ ok: true, count: res.count });
}

export async function DELETE(req: NextRequest) {
  const r = await read(req);
  if ("fail" in r) return r.fail;
  const res = await prisma.orderDispatch.deleteMany({ where: { storeId: r.storeId, orderId: { in: r.orderIds } } });
  return NextResponse.json({ ok: true, count: res.count });
}
