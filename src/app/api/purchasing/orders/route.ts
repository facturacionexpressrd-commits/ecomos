import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { authorizeStore } from "@/lib/competitors/access";
import { reportError } from "@/lib/alerts";
import { getT } from "@/lib/i18n/server";
import { parsePurchase } from "@/lib/purchasing/purchases";

// Registra una compra a un proveedor. No paga ni le escribe a nadie. products:manage.
export async function POST(req: NextRequest) {
  const t = await getT();
  const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const storeId = typeof raw.storeId === "string" ? raw.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.productsManage);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const parsed = parsePurchase(raw);
  if (!parsed.ok) return NextResponse.json({ error: t(`buy.err.${parsed.error}`) }, { status: 400 });
  const input = parsed.value;

  // Proveedor y variantes salen del navegador: los dos deben ser de ESTA tienda.
  const [vendor, variants, store] = await Promise.all([
    prisma.vendor.findFirst({ where: { id: input.vendorId, storeId: storeId!, archivedAt: null }, select: { id: true } }),
    prisma.productVariant.findMany({
      where: { storeId: storeId!, id: { in: input.items.map((i) => i.variantId) } },
      select: { id: true, title: true, product: { select: { title: true } } },
    }),
    prisma.store.findUniqueOrThrow({ where: { id: storeId! }, select: { organizationId: true } }),
  ]);
  if (!vendor) return NextResponse.json({ error: t("buy.err.vendor") }, { status: 400 });
  const titles = new Map(variants.map((v) => [v.id, v.title && v.title !== "Default Title" ? `${v.product.title} · ${v.title}` : v.product.title]));
  if (titles.size !== input.items.length) return NextResponse.json({ error: t("buy.err.items") }, { status: 400 });

  try {
    // El consecutivo puede chocar si dos personas guardan a la vez: se reintenta con el siguiente.
    for (let attempt = 0; ; attempt++) {
      const last = await prisma.purchaseOrder.findFirst({ where: { storeId: storeId! }, orderBy: { number: "desc" }, select: { number: true } });
      try {
        const po = await prisma.purchaseOrder.create({
          data: {
            storeId: storeId!,
            vendorId: vendor.id,
            number: (last?.number ?? 0) + 1,
            shippingCost: input.shippingCost,
            expectedAt: input.expectedAt,
            notes: input.notes,
            createdBy: auth.user.id,
            items: { create: input.items.map((i) => ({ storeId: storeId!, variantId: i.variantId, title: titles.get(i.variantId)!, quantity: i.quantity, unitCost: i.unitCost })) },
          },
          select: { id: true, number: true },
        });
        await prisma.auditLog.create({
          data: { organizationId: store.organizationId, storeId: storeId!, userId: auth.user.id, action: "purchase.created", metadata: { number: po.number, units: input.items.reduce((s, i) => s + i.quantity, 0) } },
        });
        return NextResponse.json({ ok: true, id: po.id, number: po.number });
      } catch (err) {
        if ((err as { code?: string }).code !== "P2002" || attempt >= 4) throw err;
      }
    }
  } catch (err) {
    await reportError(err, { where: "purchasing.create", storeId: storeId! });
    return NextResponse.json({ error: t("buy.err.fail") }, { status: 500 });
  }
}
