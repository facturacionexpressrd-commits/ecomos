import { describe, expect, it } from "vitest";
import { landedCost, parseArrivals, parseDay, parsePurchase, restockList, statusAfter } from "@/lib/purchasing/purchases";
import { shipState } from "@/lib/purchasing/shipping";
import { factsForPrompt } from "@/lib/support/facts";

const good = { vendorId: "v1", items: [{ variantId: "a", quantity: "10", unitCost: "18.005" }], shippingCost: "", expectedAt: "2026-12-31", notes: " " };
const err = (patch: Record<string, unknown>) => {
  const r = parsePurchase({ ...good, ...patch });
  return r.ok ? null : r.error;
};
const item = (p: Record<string, unknown>) => ({ items: [{ ...good.items[0], ...p }] });

describe("parsePurchase", () => {
  it("limpia una compra válida", () => {
    const r = parsePurchase(good);
    expect(r.ok && r.value).toMatchObject({ items: [{ variantId: "a", quantity: 10, unitCost: 18.01 }], shippingCost: 0, notes: null });
    expect(r.ok && r.value.expectedAt?.toISOString()).toBe("2026-12-31T00:00:00.000Z");
  });
  it("dice qué falla y nunca asume un costo de 0", () => {
    expect(err(item({ unitCost: "" }))).toBe("cost");
    expect(err(item({ unitCost: -1 }))).toBe("cost");
    expect(err(item({ quantity: 1.5 }))).toBe("quantity");
    expect(err(item({ quantity: 0 }))).toBe("quantity");
    expect(err({ items: [] })).toBe("items");
    expect(err({ items: [good.items[0], good.items[0]] })).toBe("items");
    expect(err({ vendorId: "" })).toBe("vendor");
    expect(err({ shippingCost: "abc" })).toBe("shipping");
    expect(err({ expectedAt: "2026-02-30" })).toBe("date");
  });
  it("un costo de 0 escrito a propósito sí vale", () => {
    expect(err(item({ unitCost: 0 }))).toBeNull();
  });
  it("fechas reales solamente", () => {
    expect(parseDay("2026-13-01")).toBeNull();
    expect(parseDay("ayer")).toBeNull();
  });
});

describe("costo con flete y llegadas", () => {
  it("reparte el flete por unidad", () => {
    expect(landedCost(18, 50, 100)).toBe(18.5);
    expect(landedCost(18, 50, 0)).toBe(18);
  });
  it("estado según lo recibido", () => {
    expect(statusAfter([{ quantity: 5, received: 0 }])).toBe("ordered");
    expect(statusAfter([{ quantity: 5, received: 5 }, { quantity: 2, received: 0 }])).toBe("partial");
    expect(statusAfter([{ quantity: 5, received: 5 }])).toBe("received");
  });
  it("lee llegadas y rechaza lo raro", () => {
    expect(parseArrivals([{ itemId: "a", quantity: "3" }, { itemId: "b", quantity: "" }])).toEqual([{ itemId: "a", quantity: 3 }]);
    expect(parseArrivals([{ itemId: "a", quantity: -1 }])).toBeNull();
    expect(parseArrivals([{ itemId: "a", quantity: 1 }, { itemId: "a", quantity: 1 }])).toBeNull();
    expect(parseArrivals([{ itemId: "a", quantity: 0 }])).toBeNull();
    expect(parseArrivals("x")).toBeNull();
  });
});

describe("restockList", () => {
  const v = (p: Partial<Parameters<typeof restockList>[0][number]>) => ({ variantId: "a", title: "M", stock: 2, units30: 30, incoming: 0, cost: 18, leadTimeDays: null, ...p });
  it("sugiere para cubrir la espera y un mes", () => {
    expect(restockList([v({})])[0].suggested).toBe(42); // 1/día × (14 + 30) − 2
    expect(restockList([v({ leadTimeDays: 30 })])[0].suggested).toBe(58);
  });
  it("cuenta lo que ya viene y no opina sin ventas ni inventario", () => {
    expect(restockList([v({ incoming: 40 }), v({ units30: 0 }), v({ stock: null }), v({ stock: 60 })])).toEqual([]);
  });
  it("un inventario negativo cuenta como 0 y va primero", () => {
    expect(restockList([v({}), v({ variantId: "b", stock: -3 })]).map((r) => [r.variantId, r.stock])).toEqual([["b", 0], ["a", 2]]);
  });
});

describe("shipState", () => {
  const s = (raw: unknown, p: Partial<Parameters<typeof shipState>[0]> = {}) => shipState({ raw, financialStatus: "PAID", dispatched: false, ...p });
  it("usa lo que dice Shopify", () => {
    expect(s({ displayFulfillmentStatus: "FULFILLED" })).toBe("shipped");
    expect(s({ displayFulfillmentStatus: "UNFULFILLED" })).toBe("pending");
    expect(s({ displayFulfillmentStatus: "PARTIALLY_FULFILLED" })).toBe("partial");
    expect(s({})).toBe("unknown");
  });
  it("lo marcado en EcomOS o por el proveedor cuenta como enviado", () => {
    expect(s({ displayFulfillmentStatus: "UNFULFILLED" }, { dispatched: true })).toBe("shipped");
    expect(s({}, { supplierStatus: "delivered" })).toBe("shipped");
  });
  it("cancelada, devuelta o sin pagar no se envía", () => {
    expect(s({ displayFulfillmentStatus: "UNFULFILLED", cancelledAt: "2026-12-01T00:00:00Z" })).toBe("none");
    expect(s({ displayFulfillmentStatus: "UNFULFILLED" }, { financialStatus: "PENDING" })).toBe("none");
    expect(s({ displayFulfillmentStatus: "UNFULFILLED" }, { financialStatus: "REFUNDED" })).toBe("none");
  });
});

describe("soporte conoce el envío propio", () => {
  const facts = { orderId: "o", orderName: "#1031", placedAt: "2026-12-21", financialStatus: "PAID", shipments: [], ownDispatch: { carrier: "Domex", trackingNumber: "ABC1" } };
  it("lo dice solo a quien compró", () => {
    expect(factsForPrompt({ kind: "found", facts: { ...facts, verified: true } })).toContain("Domex ABC1");
    expect(factsForPrompt({ kind: "found", facts: { ...facts, verified: false } })).not.toContain("ABC1");
  });
});
