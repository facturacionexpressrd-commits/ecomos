import { describe, expect, it } from "vitest";
import { detectAnomalies, fillDays, type DaySeries } from "@/lib/intelligence/anomalies";
import { projectNext } from "@/lib/finance/projection";

const fmt = (n: number) => `$${n}`;
const week = (o: Partial<DaySeries>) =>
  Array.from({ length: 7 }, (_, i) => ({ day: `2026-12-0${i + 1}`, orders: 5, revenue: 250, refunds: 0, adSpend: 40, ...o }));

describe("detectAnomalies", () => {
  it("un día normal no alerta", () => {
    expect(detectAnomalies([...week({}), { day: "2026-12-08", orders: 5, revenue: 250, refunds: 0, adSpend: 40 }], fmt)).toEqual([]);
  });
  it("cero ventas con una semana de base es una alerta", () => {
    const a = detectAnomalies([...week({}), { day: "2026-12-08", orders: 0, revenue: 0, refunds: 0, adSpend: 40 }], fmt);
    expect(a.map((x) => x.type)).toEqual(["no_sales"]);
  });
  it("detecta caída de ventas, devoluciones y pauta disparada", () => {
    const a = detectAnomalies([...week({}), { day: "2026-12-08", orders: 1, revenue: 100, refunds: 40, adSpend: 120 }], fmt);
    expect(a.map((x) => x.type)).toEqual(["sales_drop", "refund_spike", "spend_spike"]);
    expect(a.every((x) => x.severity === "alert")).toBe(true);
  });
  it("pauta sin ventas en una tienda que aún no vende", () => {
    const a = detectAnomalies([...week({ orders: 0, revenue: 0, adSpend: 0 }), { day: "2026-12-08", orders: 0, revenue: 0, refunds: 0, adSpend: 35 }], fmt);
    expect(a.map((x) => x.type)).toEqual(["spend_no_sales"]);
  });
  it("con poca historia no dice nada", () => {
    expect(detectAnomalies([{ day: "2026-12-08", orders: 0, revenue: 0, refunds: 0, adSpend: 0 }], fmt)).toEqual([]);
  });
});

describe("fillDays", () => {
  it("rellena días sin datos con ceros", () => {
    const s = fillDays(new Date("2026-12-01T00:00:00Z"), 3, new Map([["2026-12-02", { orders: 2, revenue: 80, refunds: 0, adSpend: 10 }]]));
    expect(s.map((d) => d.orders)).toEqual([0, 2, 0]);
  });
});

describe("projectNext", () => {
  it("proyecta 14 días con el promedio de 14 días, contando los días vacíos", () => {
    const p = projectNext([{ revenue: 700, net: 140, adSpend: 280 }], 14, 14);
    expect(p).toMatchObject({ avgDailyRevenue: 50, avgDailyNet: 10, avgDailyAdSpend: 20, revenue: 700, net: 140, adSpend: 280, activeDays: 1 });
  });
});
