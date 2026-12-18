import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { authorizeStore } from "@/lib/competitors/access";
import { normalizeUrl } from "@/lib/competitors/links";

// Alta y baja de competidores que sigue la tienda. campaigns:manage.
const MAX_COMPETITORS = 30;

export async function POST(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.campaignsManage);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const name = typeof input.name === "string" ? input.name.trim().slice(0, 100) : "";
  if (!name) return NextResponse.json({ error: "Escribe el nombre del competidor" }, { status: 400 });
  const website = normalizeUrl(typeof input.website === "string" ? input.website : null);
  const facebookPage = normalizeUrl(typeof input.facebookPage === "string" ? input.facebookPage : null);
  if (typeof input.website === "string" && input.website.trim() && !website) return NextResponse.json({ error: "La web no es una URL válida" }, { status: 400 });

  if ((await prisma.competitor.count({ where: { storeId: storeId! } })) >= MAX_COMPETITORS) {
    return NextResponse.json({ error: `Máximo ${MAX_COMPETITORS} competidores` }, { status: 400 });
  }
  const c = await prisma.competitor.create({
    data: { storeId: storeId!, name, website, facebookPage, notes: typeof input.notes === "string" ? input.notes.slice(0, 1000) || null : null },
    select: { id: true },
  });
  return NextResponse.json({ ok: true, id: c.id });
}

export async function DELETE(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown; id?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.campaignsManage);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (typeof input.id !== "string") return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
  const res = await prisma.competitor.deleteMany({ where: { id: input.id, storeId: storeId! } });
  return NextResponse.json({ ok: res.count > 0 });
}
