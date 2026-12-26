import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { sendEmail, emailLayout } from "@/lib/email";
import { authorizeTicket } from "@/lib/support/access";
import { publicStoreName } from "@/lib/support/contact";
import { inboundAddress } from "@/lib/support/classify";
import { decryptSecret } from "@/lib/crypto";
import { sendWhatsAppText, withinWindow } from "@/lib/support/whatsapp";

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

  // WhatsApp: fuera de las 24 h desde el último mensaje del cliente, Meta exige plantilla.
  let wa: { phoneNumberId: string; token: string } | null = null;
  if (ticket.channel === "whatsapp") {
    const [channel, lastIn] = await Promise.all([
      prisma.whatsAppChannel.findUnique({ where: { storeId: ticket.storeId }, select: { phoneNumberId: true, accessTokenEncrypted: true } }),
      prisma.supportMessage.findFirst({ where: { ticketId: ticket.id, direction: "inbound" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    ]);
    if (!channel || !ticket.customerPhone) return NextResponse.json({ error: "WhatsApp no está conectado en esta tienda" }, { status: 409 });
    if (!withinWindow(lastIn?.createdAt ?? null)) {
      return NextResponse.json({ error: "Pasaron más de 24 h desde el último mensaje del cliente: WhatsApp exige una plantilla aprobada. Responde desde la app de WhatsApp Business." }, { status: 409 });
    }
    wa = { phoneNumberId: channel.phoneNumberId, token: decryptSecret(channel.accessTokenEncrypted) };
  }

  // El formulario web se responde por correo, igual que un email.
  const byEmail = ticket.channel === "email" || ticket.channel === "web";
  if (byEmail && !ticket.customerEmail) return NextResponse.json({ error: "El ticket no tiene correo" }, { status: 409 });

  // Reclamar el borrador antes de enviar: dos clics a la vez no mandan dos correos.
  const claimed = await prisma.supportMessage.updateMany({ where: { id: message.id, status: "draft" }, data: { status: "sending" } });
  if (claimed.count === 0) return NextResponse.json({ error: "Este borrador ya no está pendiente" }, { status: 409 });

  let sent = true;
  let failReason = "No se pudo enviar el correo: falta verificar un dominio en Resend. Usa “Responder desde mi correo”.";
  if (wa && ticket.customerPhone) {
    const r = await sendWhatsAppText(wa.phoneNumberId, wa.token, ticket.customerPhone, text);
    sent = r.ok;
    if (!r.ok) failReason = `WhatsApp rechazó el envío: ${r.error}`;
  } else if (byEmail) {
    const domain = process.env.SUPPORT_INBOUND_DOMAIN;
    const subject = /^re:/i.test(ticket.subject) ? ticket.subject : `Re: ${ticket.subject}`;
    const html = emailLayout(`<div style="white-space:pre-wrap;font-size:15px;line-height:1.5;color:#1a1a1a">${escapeHtml(text)}</div>`, {
      brand: publicStoreName(ticket.store.name) ?? "",
      footer: "Recibes este correo porque nos escribiste. / You are receiving this because you contacted us.",
    });
    const result = await sendEmail({
      to: ticket.customerEmail!,
      subject,
      html,
      // El cliente no conoce EcomOS: ve el nombre de la tienda.
      fromName: publicStoreName(ticket.store.name) ?? "Soporte",
      ...(domain ? { replyTo: inboundAddress(ticket.storeId, domain) } : {}),
    });
    sent = result.sent;
  }

  if (!sent) {
    await prisma.supportMessage.update({ where: { id: message.id }, data: { status: "draft" } });
    return NextResponse.json({ error: failReason }, { status: 502 });
  }

  await prisma.$transaction([
    prisma.supportMessage.update({ where: { id: message.id }, data: { status: "sent", body: text, sentAt: new Date(), sentBy: user.id } }),
    prisma.supportTicket.update({ where: { id: ticket.id }, data: { status: "answered" } }),
    prisma.auditLog.create({
      data: { organizationId: ticket.store.organizationId, storeId: ticket.storeId, userId: user.id, action: "support.sent", metadata: { channel: ticket.channel } },
    }),
  ]);
  return NextResponse.json({ ok: true, test: ticket.channel === "test" });
}
