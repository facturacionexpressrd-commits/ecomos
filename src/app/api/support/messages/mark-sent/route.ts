import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorizeTicket } from "@/lib/support/access";

// "Ya respondí": la persona contestó desde su propio correo. EcomOS no envía nada; guarda lo que se
// respondió para que la conversación quede completa. approvals:decide, igual que enviar.
export async function POST(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as { messageId?: unknown; body?: unknown };
  const messageId = typeof input.messageId === "string" ? input.messageId : null;
  const text = typeof input.body === "string" ? input.body.trim() : "";
  if (!messageId || !text || text.length > 5000) return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });

  const message = await prisma.supportMessage.findUnique({ where: { id: messageId }, select: { id: true, ticketId: true } });
  if (!message) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const auth = await authorizeTicket(message.ticketId);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { user, ticket } = auth;
  if (ticket.channel !== "email" && ticket.channel !== "web") return NextResponse.json({ error: "Invalid channel" }, { status: 400 });

  const done = await prisma.$transaction(async (tx) => {
    const claimed = await tx.supportMessage.updateMany({
      where: { id: message.id, status: "draft" },
      data: { status: "sent", body: text, sentAt: new Date(), sentBy: user.id },
    });
    if (claimed.count === 0) return false;
    await tx.supportTicket.update({ where: { id: ticket.id }, data: { status: "answered" } });
    await tx.auditLog.create({
      data: { organizationId: ticket.store.organizationId, storeId: ticket.storeId, userId: user.id, action: "support.sent", metadata: { channel: ticket.channel, via: "own_email" } },
    });
    return true;
  });
  if (!done) return NextResponse.json({ error: "Este borrador ya no está pendiente" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
