import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { sendEmail, emailLayout } from "@/lib/email";
import { authorizeTicket } from "@/lib/support/access";
import { inboundAddress } from "@/lib/support/classify";

// Envía el borrador (editado o no) al cliente. Solo lo dispara una persona con approvals:decide.
// Los tickets de prueba (canal "test") se marcan enviados sin mandar correo a nadie.

const MAX_BODY = 5000;

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function POST(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as { messageId?: unknown; body?: unknown };
  const messageId = typeof input.messageId === "string" ? input.messageId : null;
  const text = typeof input.body === "string" ? input.body.trim() : "";
  if (!messageId || !text || text.length > MAX_BODY) return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });

  const message = await prisma.supportMessage.findUnique({ where: { id: messageId }, select: { id: true, ticketId: true, status: true } });
  if (!message) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const auth = await authorizeTicket(message.ticketId);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { user, ticket } = auth;

  // Reclamar el borrador antes de enviar: dos clics a la vez no mandan dos correos.
  const claimed = await prisma.supportMessage.updateMany({ where: { id: message.id, status: "draft" }, data: { status: "sending" } });
  if (claimed.count === 0) return NextResponse.json({ error: "Este borrador ya no está pendiente" }, { status: 409 });

  let sent = true;
  if (ticket.channel === "email") {
    const domain = process.env.SUPPORT_INBOUND_DOMAIN;
    const subject = /^re:/i.test(ticket.subject) ? ticket.subject : `Re: ${ticket.subject}`;
    const html = emailLayout(`<div style="white-space:pre-wrap;font-size:15px;line-height:1.5;color:#1a1a1a">${escapeHtml(text)}</div>`);
    const result = await sendEmail({
      to: ticket.customerEmail,
      subject,
      html,
      ...(domain ? { replyTo: inboundAddress(ticket.storeId, domain) } : {}),
    });
    sent = result.sent;
  }

  if (!sent) {
    await prisma.supportMessage.update({ where: { id: message.id }, data: { status: "draft" } });
    return NextResponse.json({ error: "No se pudo enviar el correo. Revisa la configuración de Resend." }, { status: 502 });
  }

  await prisma.$transaction([
    prisma.supportMessage.update({ where: { id: message.id }, data: { status: "sent", body: text, sentAt: new Date(), sentBy: user.id } }),
    prisma.supportTicket.update({ where: { id: ticket.id }, data: { status: "answered" } }),
    prisma.auditLog.create({
      data: { organizationId: ticket.store.organizationId, storeId: ticket.storeId, userId: user.id, action: "support.sent", metadata: { channel: ticket.channel } },
    }),
  ]);
  return NextResponse.json({ ok: true, test: ticket.channel !== "email" });
}
