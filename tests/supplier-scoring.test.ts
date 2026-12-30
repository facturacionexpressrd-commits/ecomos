import { describe, expect, it } from "vitest";
import { scoreSupplier, type ScoredPurchase } from "@/lib/suppliers/scoring";

const now = new Date("2026-12-30T16:00:00Z");
const po = (o: Partial<ScoredPurchase> & { cost?: number; received?: number }): ScoredPurchase => ({
  status: "received",
  orderedAt: new Date("2026-12-01T12:00:00Z"),
  expectedAt: new Date("2026-12-10T00:00:00Z"),
  receivedAt: new Date("2026-12-10T20:00:00Z"),
  items: [{ variantId: "v", quantity: 10, received: o.received ?? 10, unitCost: o.cost ?? 20 }],
  ...o,
});

describe("scoreSupplier", () => {
  it("sin compras que evaluar no pone nota", () => {
    expect(scoreSupplier([], now).score).toBeNull();
    expect(scoreSupplier([po({ status: "ordered", receivedAt: null, received: 0, expectedAt: new Date("2027-01-10T00:00:00Z") })], now)).toMatchObject({ score: null, purchases: 1 });
    expect(scoreSupplier([po({ status: "cancelled" })], now)).toMatchObject({ score: null, purchases: 0 });
  });

  it("a tiempo y completo vale 100; el día se mide en hora de RD", () => {
    // 02:00 UTC del 11 todavía es el 10 en RD.
    expect(scoreSupplier([po({ receivedAt: new Date("2026-12-11T02:00:00Z") })], now)).toMatchObject({ score: 100, onTimePct: 100, filledPct: 100 });
  });

  it("una compra vencida sin llegar cuenta como tarde y como faltante", () => {
    expect(scoreSupplier([po({}), po({ status: "ordered", receivedAt: null, received: 0 })], now)).toMatchObject({ score: 60, onTimePct: 50, filledPct: 50, priceChangePct: 0 });
  });

  it("baja la nota si sube el precio, y no la sube por encima de 100 si baja", () => {
    const later = new Date("2026-12-05T12:00:00Z");
    expect(scoreSupplier([po({ orderedAt: later, cost: 22 }), po({})], now)).toMatchObject({ priceChangePct: 10, score: 90 });
    expect(scoreSupplier([po({ orderedAt: later, cost: 18 }), po({})], now)).toMatchObject({ priceChangePct: -10, score: 100 });
  });
});
