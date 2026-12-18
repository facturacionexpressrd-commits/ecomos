import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorizeTicket } from "@/lib/support/access";

// Descarta un borrador sin enviarlo (por ejemplo, si se respondió por otro medio).
export async function POST(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as { messageId?: unknown };
  const messageId = typeof input.messageId === "string" ? input.messageId : null;
  if (!messageId) return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });

  const message = await prisma.supportMessage.findUnique({ where: { id: messageId }, select: { id: true, ticketId: true } });
  if (!message) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const auth = await authorizeTicket(message.ticketId);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const res = await prisma.supportMessage.updateMany({ where: { id: message.id, status: "draft" }, data: { status: "discarded" } });
  if (res.count === 0) return NextResponse.json({ error: "Este borrador ya no está pendiente" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
