import { describe, expect, it } from "vitest";
import { orderProfit } from "@/lib/finance/order-profit";
import { contributionMargin, metricsByDay } from "@/lib/finance/order-days";
import { buildPeriodPnl } from "@/lib/finance/period-pnl";

const fees = { feePercent: 2.9, feeFixed: 0.3 };

describe("orderProfit", () => {
  it("resta costo y comisión, y no cobra comisión a un pago manual", () => {
    const lines = [{ quantity: 1, unitCost: 18 }];
    expect(orderProfit({ totalPrice: 50, refunded: 0, lines }, fees)).toBe(30.25);
    expect(orderProfit({ totalPrice: 50, refunded: 0, noFee: true, lines }, fees)).toBe(32);
  });
  it("una venta por debajo del costo sale negativa", () => {
    expect(orderProfit({ totalPrice: 10, refunded: 0, noFee: true, lines: [{ quantity: 1, unitCost: 18 }] }, fees)).toBe(-8);
  });
  it("sin costo o sin líneas dice que no sabe, no $0", () => {
    expect(orderProfit({ totalPrice: 50, refunded: 0, lines: [{ quantity: 1, unitCost: null }] }, fees)).toBeNull();
    expect(orderProfit({ totalPrice: 50, refunded: 0, lines: [] }, fees)).toBeNull();
  });
  it("la suma de las órdenes da la misma utilidad que Finanzas (salvo redondeo de centavos)", () => {
    const orders = [
      { placedAt: new Date("2026-12-21T22:42:00Z"), totalPrice: 50, refunded: 0, noFee: true, lines: [{ quantity: 1, unitCost: 18 }] },
      { placedAt: new Date("2026-12-20T12:10:00Z"), totalPrice: 40, refunded: 5, lines: [{ quantity: 1, unitCost: 18 }] },
    ];
    const pnl = buildPeriodPnl(metricsByDay(orders, fees), []);
    expect(orders.reduce((s, o) => s + orderProfit(o, fees)!, 0)).toBeCloseTo(pnl.netProfit, 1);
  });
});

describe("contributionMargin", () => {
  it("pondera por ingresos y no divide entre cero", () => {
    expect(contributionMargin([{ grossRevenue: 100, contributionProfit: 50 }, { grossRevenue: 300, contributionProfit: 30 }])).toBe(0.2);
    expect(contributionMargin([])).toBeNull();
    expect(contributionMargin([{ grossRevenue: 0, contributionProfit: 0 }])).toBeNull();
  });
});
