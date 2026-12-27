import { describe, expect, it } from "vitest";
import { metricsByDay, orderDays } from "@/lib/finance/order-days";

describe("orderDays", () => {
  it("agrupa por día de RD, sin repetir y en orden", () => {
    const days = orderDays([
      new Date("2026-12-16T23:30:00Z"), // 7:30 p. m. del 16
      new Date("2026-12-15T10:00:00Z"),
      new Date("2026-12-16T01:00:00Z"), // 9:00 p. m. del 15
      new Date("2026-12-17T03:59:59Z"), // 11:59 p. m. del 16
    ]);
    expect(days.map((d) => d.toISOString())).toEqual(["2026-12-15T00:00:00.000Z", "2026-12-16T00:00:00.000Z"]);
  });

  it("sin órdenes no hay días", () => {
    expect(orderDays([])).toEqual([]);
  });
});

describe("metricsByDay", () => {
  it("suma cada orden en su día, con comisión y costo", () => {
    const order = (at: string, totalPrice: number) => ({
      placedAt: new Date(at),
      totalPrice,
      refunded: 0,
      lines: [{ quantity: 2, unitCost: 5 }],
    });
    const rows = metricsByDay(
      [order("2026-12-21T22:31:00Z", 50), order("2026-12-20T16:10:00Z", 40), order("2026-12-21T22:30:00Z", 50)],
      { feePercent: 10, feeFixed: 1 }
    );
    expect(rows.map((r) => [r.date.toISOString().slice(0, 10), r.grossRevenue, r.fees, r.cogs])).toEqual([
      ["2026-12-20", 40, 5, 10],
      ["2026-12-21", 100, 12, 20],
    ]);
  });
});
