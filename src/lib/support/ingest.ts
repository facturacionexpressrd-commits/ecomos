import { prisma } from "@/lib/db";
import { reportError } from "@/lib/alerts";
import { notifyApprovers } from "@/lib/approval/recommender";
import { publicStoreName } from "./contact";
import { baseSubject, classifyIntent, extractOrderNumber, needsHuman, stripQuoted } from "./classify";
import { factsForPrompt, lookupOrder } from "./lookup";
import { buildPrompt, draftReply, fallbackDraft } from "./draft";

// Núcleo del Customer Service Agent, independiente del canal: el webhook de email (y luego
// WhatsApp) solo traduce su formato a InboundMessage y llama a ingestInbound. El agente NUNCA
// envía: deja un borrador y, si el caso toca dinero o una queja, abre un caso en Aprobaciones.

export type InboundMessage = {
  storeId: string; // ya resuelto y verificado por quien llama
  channel: "email" | "whatsapp" | "web" | "test";
  fromEmail: string | null;
  /** WhatsApp: número en dígitos, sin "+". */
  fromPhone?: string | null;
  fromName: string | null;
  subject: string;
  body: string;
  providerId: string; // id del proveedor: una entrega repetida no duplica nada
};

const THREAD_WINDOW_DAYS = 14;

export async function ingestInbound(msg: InboundMessage): Promise<{ ticketId: string; duplicate: boolean }> {
  const dup = await prisma.supportMessage.findUnique({ where: { providerId: msg.providerId }, select: { ticketId: true } });
  if (dup) return { ticketId: dup.ticketId, duplicate: true };

  const store = await prisma.store.findUniqueOrThrow({
    where: { id: msg.storeId },
    select: { id: true, organizationId: true, name: true },
  });
  // Los clientes nunca deben ver "xxxx.myshopify.com" como nombre de la tienda.
  const storeName = publicStoreName(store.name);

  const text = stripQuoted(msg.body) || msg.body.trim();
  const intent = classifyIntent(`${msg.subject}\n${text}`);
  const human = needsHuman(intent);
  const email = msg.fromEmail?.toLowerCase() ?? null;
  const phone = msg.fromPhone ?? null;
  if (!email && !phone) throw new Error("Mensaje sin remitente");
  const lookup = await lookupOrder(store.id, { email, phone }, extractOrderNumber(`${msg.subject}\n${text}`));
  const orderId = lookup.kind === "found" && lookup.facts.verified ? lookup.facts.orderId : null;

  // Misma conversación: mismo cliente, mismo asunto base, abierta en los últimos 14 días.
  const since = new Date(Date.now() - THREAD_WINDOW_DAYS * 86_400_000);
  const recent = await prisma.supportTicket.findMany({
    where: {
      storeId: store.id,
      ...(email ? { customerEmail: email } : { customerPhone: phone }),
      // El formulario web se responde por correo: si el cliente contesta, sigue la misma conversación.
      channel: msg.channel === "email" ? { in: ["email", "web"] } : msg.channel,
      updatedAt: { gte: since },
      status: { not: "closed" },
    },
    select: { id: true, subject: true, needsHuman: true },
    orderBy: { updatedAt: "desc" },
    take: 10,
  });
  // WhatsApp no tiene asunto: es una sola conversación abierta por cliente.
  const existing = msg.channel === "whatsapp" ? recent[0] : recent.find((t) => baseSubject(t.subject) === baseSubject(msg.subject));

  let draft: string | null = null;
  try {
    draft = await draftReply(
      buildPrompt({ storeName, customerName: msg.fromName, intent, needsHuman: human, message: text, facts: factsForPrompt(lookup), channel: msg.channel }),
    );
  } catch (err) {
    await reportError(err, { where: "support.draft", storeId: store.id });
  }
  draft ??= fallbackDraft(storeName, msg.fromName, human);

  const ticket = await prisma.$transaction(async (tx) => {
    const t = existing
      ? await tx.supportTicket.update({
          where: { id: existing.id },
          data: { status: "open", intent, needsHuman: existing.needsHuman || human, ...(orderId ? { orderId } : {}) },
          select: { id: true },
        })
      : await tx.supportTicket.create({
          data: {
            storeId: store.id,
            channel: msg.channel,
            customerEmail: email,
            customerPhone: phone,
            customerName: msg.fromName,
            subject: msg.subject.slice(0, 300) || "(sin asunto)",
            intent,
            needsHuman: human,
            orderId,
          },
          select: { id: true },
        });
    // Un borrador viejo sin enviar queda descartado: solo vale el que responde a lo último.
    await tx.supportMessage.updateMany({ where: { ticketId: t.id, status: "draft" }, data: { status: "discarded" } });
    await tx.supportMessage.create({
      data: { ticketId: t.id, storeId: store.id, direction: "inbound", status: "received", body: text.slice(0, 20_000), providerId: msg.providerId },
    });
    await tx.supportMessage.create({
      data: { ticketId: t.id, storeId: store.id, direction: "outbound", status: "draft", body: draft! },
    });
    await tx.auditLog.create({
      data: { organizationId: store.organizationId, storeId: store.id, action: "support.received", metadata: { intent, needsHuman: human, channel: msg.channel } },
    });
    return t;
  });

  if (human && !(existing?.needsHuman)) await escalate(store.id, ticket.id, intent, msg.subject);
  return { ticketId: ticket.id, duplicate: false };
}

/** Abre un caso en Aprobaciones (sin ejecutor: aprobar no mueve dinero, solo deja constancia). */
async function escalate(storeId: string, ticketId: string, intent: string, subject: string) {
  const labels: Record<string, string> = {
    refund: "pide un reembolso",
    return: "pide una devolución o cambio",
    cancel: "pide cancelar",
    address_change: "pide cambiar la dirección",
    complaint: "tiene una queja",
  };
  const title = `Soporte · Un cliente ${labels[intent] ?? "necesita a una persona"}: “${subject}”`.slice(0, 200);
  try {
    await prisma.approvalAction.create({
      data: {
        storeId,
        actionType: "support_escalation",
        title,
        description: "El agente dejó un borrador en la Bandeja de soporte. Decide qué hacer y envía la respuesta desde allí.",
        data: { ticketId, intent },
        priority: intent === "complaint" || intent === "refund" ? "high" : "medium",
        confidenceScore: 0,
        reasoning: "El caso toca dinero o una queja: el agente no decide.",
        executiveExplanation: "Un cliente necesita una decisión de una persona.",
        createdBy: "system:support-agent",
      },
    });
    await notifyApprovers(storeId, title);
  } catch (err) {
    await reportError(err, { where: "support.escalate", storeId });
  }
}
