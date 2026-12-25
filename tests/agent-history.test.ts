import { beforeEach, describe, expect, it, vi } from "vitest";

const agentConversation = { upsert: vi.fn(), update: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn() };
const agentConversationMessage = { createMany: vi.fn() };
vi.mock("@/lib/db", () => ({ prisma: { agentConversation, agentConversationMessage } }));

const { saveExchange, isConversationId, deleteConversation } = await import("@/lib/agents/history");
const { mergeThreads } = await import("@/lib/agents/merge-threads");

const input = {
  conversationId: "3f2b8c1e-9a4d-4c7e-8f10-2b6a5d9e1c33",
  organizationId: "o1",
  storeId: "s1",
  userId: "u1",
  question: "¿Cuánto vendí?",
  reply: "Nada todavía.",
  metadata: { activity: [], sources: [], truncated: false },
};

describe("historial del Operator", () => {
  beforeEach(() => vi.resetAllMocks());

  it("guarda pregunta y respuesta en una conversación propia", async () => {
    agentConversation.upsert.mockResolvedValue({ userId: "u1", storeId: "s1" });
    expect(await saveExchange(input)).toBe(true);
    expect(agentConversationMessage.createMany.mock.calls[0][0].data).toHaveLength(2);
  });

  it("no escribe en la conversación de otro usuario o de otra tienda", async () => {
    for (const owner of [{ userId: "u2", storeId: "s1" }, { userId: "u1", storeId: "s2" }]) {
      agentConversation.upsert.mockResolvedValue(owner);
      expect(await saveExchange(input)).toBe(false);
    }
    expect(agentConversationMessage.createMany).not.toHaveBeenCalled();
  });

  it("borra solo conversaciones del usuario y exige un UUID", async () => {
    await deleteConversation("u1", input.conversationId);
    expect(agentConversation.deleteMany).toHaveBeenCalledWith({ where: { id: input.conversationId, userId: "u1" } });
    expect(isConversationId("t-1-4321")).toBe(false);
  });

  it("une el historial local con el del servidor", () => {
    const th = (id: string, updatedAt: number, n: number, saved?: boolean) => ({ id, updatedAt, saved, turns: Array(n).fill(0) });
    const merged = mergeThreads(
      [th("local", 1, 2), th("borrada", 2, 2, true), th("nueva", 20, 2, true), th("a", 3, 4, true)],
      [th("a", 3, 2, true), th("otro-equipo", 5, 2, true)],
      10
    );
    expect(merged.map((t) => t.id)).toEqual(["nueva", "otro-equipo", "a", "local"]);
    expect(merged.find((t) => t.id === "a")?.turns).toHaveLength(4);
  });
});
