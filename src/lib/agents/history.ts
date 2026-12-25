// Historial del Operator en la base de datos. Cada consulta filtra por usuario y tienda: una
// conversación es privada de quien la escribió. El llamador ya validó el acceso a la tienda.
import { prisma } from "@/lib/db";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isConversationId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

export type ExchangeInput = {
  conversationId: string;
  organizationId: string;
  storeId: string;
  userId: string;
  question: string;
  reply: string;
  metadata: { activity: unknown[]; sources: unknown[]; truncated: boolean };
  now?: Date;
};

/** Guarda una pregunta y su respuesta. false si el id pertenece a otro usuario o tienda. */
export async function saveExchange(input: ExchangeInput): Promise<boolean> {
  const { conversationId: id, organizationId, storeId, userId, question, reply, now = new Date() } = input;
  const title = question.replace(/\s+/g, " ").slice(0, 40);
  const conversation = await prisma.agentConversation.upsert({
    where: { id },
    create: { id, organizationId, storeId, userId, title },
    update: {},
    select: { userId: true, storeId: true },
  });
  if (conversation.userId !== userId || conversation.storeId !== storeId) return false;

  await prisma.agentConversationMessage.createMany({
    data: [
      { conversationId: id, role: "user", content: question, createdAt: now },
      {
        conversationId: id,
        role: "assistant",
        content: reply,
        metadata: JSON.parse(JSON.stringify(input.metadata)),
        createdAt: new Date(now.getTime() + 1),
      },
    ],
  });
  await prisma.agentConversation.update({ where: { id }, data: { updatedAt: now } });
  return true;
}

export function listConversations(userId: string, storeId: string) {
  return prisma.agentConversation.findMany({
    where: { userId, storeId },
    orderBy: { updatedAt: "desc" },
    take: 50,
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
}

export function deleteConversation(userId: string, id: string) {
  return prisma.agentConversation.deleteMany({ where: { id, userId } });
}
