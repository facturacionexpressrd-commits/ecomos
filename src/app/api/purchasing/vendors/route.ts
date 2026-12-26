import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { authorizeStore } from "@/lib/competitors/access";
import { getT } from "@/lib/i18n/server";

// Alta y archivo de proveedores propios. products:manage.
const MAX_VENDORS = 200;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);

export async function POST(req: NextRequest) {
  const t = await getT();
  const input = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.productsManage);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const name = text(input.name, 100);
  if (!name) return NextResponse.json({ error: t("buy.err.vendorName") }, { status: 400 });
  const email = text(input.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: t("buy.err.vendorEmail") }, { status: 400 });
  const rawLead = input.leadTimeDays;
  const lead = rawLead === undefined || rawLead === null || rawLead === "" ? null : Number(rawLead);
  if (lead !== null && (!Number.isInteger(lead) || lead < 0 || lead > 365)) return NextResponse.json({ error: t("buy.err.lead") }, { status: 400 });
  if ((await prisma.vendor.count({ where: { storeId: storeId! } })) >= MAX_VENDORS) return NextResponse.json({ error: t("buy.err.tooMany") }, { status: 400 });

  const v = await prisma.vendor.create({
    data: { storeId: storeId!, name, contactName: text(input.contactName, 100), email, phone: text(input.phone, 40), leadTimeDays: lead, notes: text(input.notes, 1000) },
    select: { id: true },
  });
  return NextResponse.json({ ok: true, id: v.id });
}

/** Archiva: sus compras se conservan. */
export async function DELETE(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown; id?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.productsManage);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (typeof input.id !== "string") return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
  const res = await prisma.vendor.updateMany({ where: { id: input.id, storeId: storeId!, archivedAt: null }, data: { archivedAt: new Date() } });
  return NextResponse.json({ ok: res.count > 0 });
}
