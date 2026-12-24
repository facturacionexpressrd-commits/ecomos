import { describe, it, expect, vi, beforeEach } from "vitest";

const db = vi.hoisted(() => ({
  approvalAction: { findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn(), update: vi.fn(), findUniqueOrThrow: vi.fn() },
  auditLog: { create: vi.fn() },
  store: { findUniqueOrThrow: vi.fn(), findUnique: vi.fn() },
  productVariant: { findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  metaCampaign: { findMany: vi.fn() },
  metaAdSet: { aggregate: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/approval/recommender", () => ({ notifyApprovers: vi.fn() }));
vi.mock("@/lib/meta/actions", () => ({ setCampaignBudget: vi.fn(), setCampaignStatus: vi.fn() }));
vi.mock("@/lib/suppliers/cj-service", () => ({ linkVariant: vi.fn() }));
vi.mock("@/lib/alerts", () => ({ reportError: vi.fn() }));

import { WRITE_TOOLS } from "@/lib/agents/write-tools";
import { toolsForGrants } from "@/lib/agents/tools";
import { EXECUTORS } from "@/lib/approval/decide";
import { setCampaignStatus } from "@/lib/meta/actions";

const ctx = { storeId: "store-a", userId: "user-1", grants: [] };
const run = (name: string, raw: unknown) => {
  const tool = WRITE_TOOLS.find((t) => t.name === name)!;
  return tool.run(ctx, tool.parseInput(raw));
};

beforeEach(() => {
  vi.clearAllMocks();
  db.store.findUniqueOrThrow.mockResolvedValue({ organizationId: "org" });
  db.approvalAction.findFirst.mockResolvedValue(null);
  db.approvalAction.create.mockResolvedValue({ id: "ap-1" });
  db.productVariant.findMany.mockResolvedValue([
    { id: "v1", sku: "ABC", price: 20, cost: 5, product: { title: "Gorra" } },
  ]);
  db.metaCampaign.findMany.mockResolvedValue([{ id: "c1", name: "Verano", status: "ACTIVE", adSets: [] }]);
});

describe("operator proposals", () => {
  it("only creates a pending approval: the variant is not touched", async () => {
    await run("proponer_cambio_catalogo", { sku: "ABC", campo: "costo", valorUsd: 7.5, motivo: "subió" });
    const { data } = db.approvalAction.create.mock.calls[0][0];
    expect(data).toMatchObject({ storeId: "store-a", actionType: "cost_update", data: { variantId: "v1", cost: 7.5 } });
    expect(data.status).toBeUndefined(); // el esquema lo pone en "pending"
    expect(db.productVariant.updateMany).not.toHaveBeenCalled();
    expect(db.productVariant.findMany.mock.calls[0][0].where).toEqual({ storeId: "store-a", sku: "ABC" });
  });

  it("does not call Meta when proposing a pause", async () => {
    await run("proponer_cambio_campana", { campana: "Verano", accion: "pausar", motivo: "sin ventas" });
    expect(db.approvalAction.create.mock.calls[0][0].data.actionType).toBe("campaign_pause");
    expect(setCampaignStatus).not.toHaveBeenCalled();
  });

  it("does not duplicate a request that is already pending", async () => {
    db.approvalAction.findFirst.mockResolvedValue({ title: "ya" });
    await run("proponer_cambio_catalogo", { sku: "ABC", campo: "precio", valorUsd: 25, motivo: "x" });
    expect(db.approvalAction.create).not.toHaveBeenCalled();
  });

  it("refuses to guess between variants sharing a SKU", async () => {
    db.productVariant.findMany.mockResolvedValue([{}, {}]);
    await expect(run("proponer_proveedor_cj", { sku: "ABC", referenciaCj: "CJ1", motivo: "x" })).rejects.toThrow(/varias/);
  });

  it("hides proposals from users without the manage capability", () => {
    const names = toolsForGrants([{ storeId: "store-a", capabilities: ["store:read"] }], "store-a").map((t) => t.name);
    expect(names.filter((n) => n.startsWith("proponer_"))).toEqual([]);
  });

  it("applies an approved cost only within the approving store", async () => {
    db.productVariant.updateMany.mockResolvedValue({ count: 0 });
    await expect(EXECUTORS.cost_update({ storeId: "store-b", userId: "u" }, { variantId: "v1", cost: 7 })).rejects.toThrow();
    expect(db.productVariant.updateMany.mock.calls[0][0].where).toEqual({ id: "v1", storeId: "store-b" });
  });
});
