import { beforeEach, describe, expect, it, vi } from "vitest";

const findMany = vi.fn();
const create = vi.fn(async () => ({ id: "nuevo" }));
const update = vi.fn(async () => ({ id: "t1" }));
const tx = {
  supportTicket: { create, update },
  supportMessage: { updateMany: vi.fn(), create: vi.fn() },
  auditLog: { create: vi.fn() },
};
vi.mock("@/lib/db", () => ({
  prisma: {
    supportMessage: { findUnique: async () => null },
    store: { findUniqueOrThrow: async () => ({ id: "s1", organizationId: "o1", name: "30 Deep" }) },
    supportTicket: { findMany },
    $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
  },
}));
vi.mock("@/lib/support/lookup", () => ({ lookupOrder: async () => ({ kind: "none" }), factsForPrompt: () => "" }));
vi.mock("@/lib/support/draft", () => ({ buildPrompt: () => "", draftReply: async () => "ok", fallbackDraft: () => "ok" }));
vi.mock("@/lib/approval/recommender", () => ({ notifyApprovers: vi.fn() }));

const { ingestInbound } = await import("@/lib/support/ingest");
const msg = (channel: "email" | "web") => ({
  storeId: "s1", channel, fromEmail: "Ana@x.com", fromName: "Ana", subject: "Re: Question about a product", body: "Gracias", providerId: `${channel}:1`,
});

beforeEach(() => {
  findMany.mockReset();
  create.mockClear();
  update.mockClear();
});

describe("respuesta por correo a un mensaje de la página de contacto", () => {
  it("continúa la misma conversación", async () => {
    findMany.mockResolvedValue([{ id: "t1", subject: "Question about a product", needsHuman: false }]);
    expect(await ingestInbound(msg("email"))).toEqual({ ticketId: "t1", duplicate: false });
    expect(findMany.mock.calls[0][0].where).toMatchObject({ storeId: "s1", customerEmail: "ana@x.com", channel: { in: ["email", "web"] } });
    expect(create).not.toHaveBeenCalled();
  });
  it("un mensaje nuevo del formulario solo se une a otros del formulario", async () => {
    findMany.mockResolvedValue([]);
    await ingestInbound(msg("web"));
    expect(findMany.mock.calls[0][0].where.channel).toBe("web");
    expect(create).toHaveBeenCalled();
  });
});
