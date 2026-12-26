import { describe, expect, it } from "vitest";
import { forecastDemand, variantsRunningOut } from "@/lib/demand/forecast";
import { segmentCustomers } from "@/lib/retention/segments";
import { flagQuality } from "@/lib/suppliers/quality";
import { negotiationDraft, negotiationTargets } from "@/lib/suppliers/negotiation";
import { makeT } from "@/lib/i18n";

describe("forecastDemand", () => {
  it("calcula días de inventario y pone primero lo que se agota", () => {
    const rows = forecastDemand([
      { id: "a", title: "a", stock: 100, units30: 30, unitsPrev30: 10 },
      { id: "b", title: "b", stock: 5, units30: 15, unitsPrev30: 0 },
      { id: "c", title: "c", stock: 9, units30: 0, unitsPrev30: 0 },
    ]);
    expect(rows.map((r) => r.id)).toEqual(["b", "a"]);
    expect(rows[0]).toMatchObject({ daysLeft: 10, restock: true, changePct: null });
    expect(rows[1]).toMatchObject({ daysLeft: 100, changePct: 200 });
  });
});

describe("variantsRunningOut", () => {
  it("encuentra la talla que se acaba y no opina sin datos", () => {
    expect(
      variantsRunningOut([
        { title: "M", stock: 2, units30: 10 },
        { title: "L", stock: -1, units30: 3 },
        { title: "S", stock: 50, units30: 3 },
        { title: "XL", stock: null, units30: 9 },
        { title: "2XL", stock: 0, units30: 0 },
      ])
    ).toEqual([
      { title: "L", daysLeft: 0 },
      { title: "M", daysLeft: 6 },
    ]);
  });
});

describe("segmentCustomers", () => {
  const now = new Date("2026-12-23T00:00:00Z");
  const ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
  it("agrupa según historial y omite a quien no tiene correo", () => {
    const rows = segmentCustomers(
      [
        { id: "lapsed", name: null, email: "a@x.com", orderDates: [ago(120)] },
        { id: "risk", name: null, email: "b@x.com", orderDates: [ago(200), ago(70)] },
        { id: "new", name: null, email: "c@x.com", orderDates: [ago(10)] },
        { id: "fine", name: null, email: "d@x.com", orderDates: [ago(100), ago(5)] },
        { id: "noemail", name: null, email: null, orderDates: [ago(120)] },
      ],
      now,
    );
    expect(rows.map((r) => [r.id, r.segment])).toEqual([["risk", "at_risk"], ["new", "new"], ["lapsed", "lapsed"]]);
  });
});

describe("flagQuality", () => {
  it("exige una base mínima", () => {
    const rows = flagQuality([
      { id: "bad", title: "bad", sold: 10, refunded: 3, lowReviews: 0 },
      { id: "one", title: "one", sold: 2, refunded: 1, lowReviews: 1 },
    ]);
    expect(rows.map((r) => r.id)).toEqual(["bad"]);
    expect(rows[0].refundPct).toBe(30);
  });
});

describe("negotiation", () => {
  it("elige márgenes bajos y no afirma ventas que no hubo", () => {
    const targets = negotiationTargets([
      { id: "thin", title: "Tee", supplier: null, price: 20, cost: 14, sold90: 0 },
      { id: "fat", title: "Cap", supplier: null, price: 30, cost: 5, sold90: 9 },
    ]);
    expect(targets.map((t) => t.id)).toEqual(["thin"]);
    const draft = negotiationDraft(targets[0], "$14.00", makeT("en"));
    expect(draft).toContain("$14.00");
    expect(draft).not.toContain("last 90 days");
  });
});
