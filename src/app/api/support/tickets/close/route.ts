import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorizeTicket } from "@/lib/support/access";

// Cierra una conversación. Un correo nuevo del cliente abre otra.
export async function POST(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as { ticketId?: unknown };
  const ticketId = typeof input.ticketId === "string" ? input.ticketId : null;
  if (!ticketId) return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });

  const auth = await authorizeTicket(ticketId);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  await prisma.$transaction([
    prisma.supportMessage.updateMany({ where: { ticketId, status: "draft" }, data: { status: "discarded" } }),
    prisma.supportTicket.update({ where: { id: ticketId }, data: { status: "closed" } }),
  ]);
  return NextResponse.json({ ok: true });
}
