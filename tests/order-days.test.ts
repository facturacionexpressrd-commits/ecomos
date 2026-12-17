import { describe, expect, it } from "vitest";
import { utcOrderDays } from "@/lib/finance/order-days";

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
