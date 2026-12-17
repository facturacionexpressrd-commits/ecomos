import { describe, expect, it } from "vitest";
import { buildPeriodPnl, productMargins } from "@/lib/finance/period-pnl";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("buildPeriodPnl", () => {
  it("resta todos los costos y el gasto de la misma ventana", () => {
    const pnl = buildPeriodPnl(
      [
        { date: d("2026-12-15"), grossRevenue: 1000, refunds: 50, fees: 30, cogs: 300 },
        { date: d("2026-12-16"), grossRevenue: 500, refunds: 0, fees: 15, cogs: 150 },
      ],
      [
        { date: d("2026-12-15"), spend: 200 },
        { date: d("2026-12-16"), spend: 100 },
      ]
    );
    expect(pnl.revenue).toBe(1500);
    expect(pnl.adSpend).toBe(300);
    expect(pnl.netProfit).toBe(1500 - 50 - 45 - 450 - 300);
    expect(pnl.marginPct).toBe(43.7);
    expect(pnl.daily).toEqual([
      { day: "2026-12-15", revenue: 1000, net: 420 },
      { day: "2026-12-16", revenue: 500, net: 235 },
    ]);
  });

  it("un día con pauta y sin ventas cuenta como pérdida", () => {
    const pnl = buildPeriodPnl([], [{ date: d("2026-12-16"), spend: 80 }]);
    expect(pnl.netProfit).toBe(-80);
    expect(pnl.marginPct).toBeNull();
    expect(pnl.daily).toEqual([{ day: "2026-12-16", revenue: 0, net: -80 }]);
  });

  it("sin datos no inventa nada", () => {
    const pnl = buildPeriodPnl([], []);
    expect(pnl.revenue).toBe(0);
    expect(pnl.netProfit).toBe(0);
    expect(pnl.marginPct).toBeNull();
    expect(pnl.daily).toEqual([]);
  });
});

describe("productMargins", () => {
  it("agrupa por producto y marca costos faltantes", () => {
    const rows = productMargins([
      { productId: "a", title: "Roller", quantity: 2, netAmount: 50, unitCost: 8 },
      { productId: "a", title: "Roller", quantity: 1, netAmount: 25, unitCost: 8 },
      { productId: "b", title: "Lámpara", quantity: 1, netAmount: 90, unitCost: null },
    ]);
    expect(rows[0]).toMatchObject({ productId: "b", revenue: 90, productCost: 0, missingCost: true });
    expect(rows[1]).toMatchObject({ productId: "a", units: 3, revenue: 75, productCost: 24, grossProfit: 51, missingCost: false });
  });
});
