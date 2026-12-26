import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { authorizeStore } from "@/lib/competitors/access";
import { getT } from "@/lib/i18n/server";

// Nombre de la tienda que ven el equipo y los clientes (página de contacto y firmas). No cambia nada
// en Shopify. store:connect.
export async function POST(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown; name?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.storeConnect);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const name = typeof input.name === "string" ? input.name.replace(/\s+/g, " ").trim() : "";
  if (name.length < 2 || name.length > 60) return NextResponse.json({ error: (await getT())("contact.nameInvalid") }, { status: 400 });
  await prisma.store.update({ where: { id: storeId! }, data: { name } });
  return NextResponse.json({ ok: true });
}
