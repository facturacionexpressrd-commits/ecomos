import { describe, expect, it } from "vitest";
import { scoreOrders, type FraudOrder } from "@/lib/risk/fraud";
import { checkCompliance } from "@/lib/risk/compliance";
import { buildEvidence } from "@/lib/risk/evidence";
import { makeT } from "@/lib/i18n";

const order = (id: string, extra: Partial<FraudOrder> = {}): FraudOrder => ({
  id,
  customerId: null,
  total: 50,
  currency: "USD",
  placedAt: new Date("2026-12-01T12:00:00Z"),
  lines: [{ variantId: "v1", quantity: 1 }],
  transactions: [{ status: "SUCCESS" }],
  refunded: false,
  ...extra,
});

describe("scoreOrders", () => {
  it("no marca órdenes normales", () => {
    expect(scoreOrders([1, 2, 3, 4, 5].map((n) => order(String(n))))).toEqual([]);
  });

  it("marca un monto muy por encima de lo normal, solo con base suficiente", () => {
    const big = order("big", { total: 500 });
    expect(scoreOrders([big, order("a")])).toEqual([]);
    const [r] = scoreOrders([big, ...["a", "b", "c", "d"].map((id) => order(id))]);
    expect(r).toMatchObject({ orderId: "big", level: "media", signals: [{ code: "high_value", count: 10 }] });
  });

  it("marca pagos fallidos repetidos como riesgo alto", () => {
    const [r] = scoreOrders([order("x", { transactions: [{ status: "FAILURE" }, { status: "error" }] })]);
    expect(r).toMatchObject({ level: "alta", signals: [{ code: "failed_payments", count: 2 }] });
  });

  it("marca varias órdenes del mismo cliente en 24 h", () => {
    const res = scoreOrders(["a", "b", "c"].map((id) => order(id, { customerId: "c1" })));
    expect(res).toHaveLength(3);
    expect(res[0].signals[0]).toEqual({ code: "rapid_orders", count: 3 });
  });
});

describe("checkCompliance", () => {
  const check = (title: string, html = "") => checkCompliance({ title, raw: { descriptionHtml: html } }).map((f) => f.code);

  it("encuentra frases de riesgo en título y descripción", () => {
    expect(check("Crema", "<p>Cura el dolor, 100% garantizado.</p>")).toEqual(["health_claim", "absolute_guarantee"]);
    expect(check("Réplica de reloj")).toEqual(["counterfeit"]);
  });

  it("no confunde palabras que contienen las frases", () => {
    expect(check("Lavado oscuro, edición 1 of 1", "<p>Manicura segura.</p>")).toEqual([]);
  });
});

describe("buildEvidence", () => {
  it("incluye pago y seguimiento, y dice cuando algo falta", () => {
    const text = buildEvidence(
      {
        name: "#1001",
        placedAt: new Date("2026-12-01T12:00:00Z"),
        total: 80,
        currency: "USD",
        financialStatus: "PAID",
        customerName: null,
        customerEmail: null,
        priorOrders: 0,
        lines: [{ title: "Hoodie", quantity: 1 }],
        transactions: [{ kind: "SALE", status: "SUCCESS", gateway: "shopify_payments", amount: 80, processedAt: null }],
        refunds: [],
        shipments: [{ carrier: "UPS", trackingNumber: "1Z9", deliveredAt: new Date("2026-12-05T00:00:00Z") }],
      },
      makeT("en"),
    );
    expect(text).toContain("#1001");
    expect(text).toContain("1Z9");
    expect(text).toContain("Delivered 2026-12-05");
    expect(text).toContain("Refunds\nNone on record");
  });
});
