import { describe, expect, it } from "vitest";
import { metricsByDay, utcOrderDays } from "@/lib/finance/order-days";

describe("utcOrderDays", () => {
  it("agrupa por día UTC, sin repetir y en orden", () => {
    const days = utcOrderDays([
      new Date("2026-12-16T23:30:00Z"),
      new Date("2026-12-15T10:00:00Z"),
      new Date("2026-12-16T01:00:00Z"),
    ]);
    expect(days.map((d) => d.toISOString())).toEqual(["2026-12-15T00:00:00.000Z", "2026-12-16T00:00:00.000Z"]);
  });

  it("sin órdenes no hay días", () => {
    expect(utcOrderDays([])).toEqual([]);
  });
});

describe("metricsByDay", () => {
  it("suma cada orden en su día UTC, con comisión y costo", () => {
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
