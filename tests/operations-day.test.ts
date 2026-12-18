import { describe, expect, it } from "vitest";
import { buildDayEvents, startOfRdDay, isPaid } from "@/lib/operations-day";

describe("startOfRdDay", () => {
  it("usa la medianoche de RD (UTC-4)", () => {
    expect(startOfRdDay(new Date("2026-12-18T02:30:00Z")).toISOString()).toBe("2026-12-17T04:00:00.000Z");
    expect(startOfRdDay(new Date("2026-12-18T05:00:00Z")).toISOString()).toBe("2026-12-18T04:00:00.000Z");
  });
});

describe("buildDayEvents", () => {
  it("ordena lo más reciente primero y marca incidencias abiertas", () => {
    const events = buildDayEvents({
      orders: [{ name: "#1001", placedAt: new Date("2026-12-17T12:00:00Z"), total: "$40", financialStatus: "PAID" }],
      supplierOrders: [{ orderName: "#1001", supplier: "cj", status: "pending", at: new Date("2026-12-17T12:05:00Z") }],
      exceptions: [
        { orderName: "#1001", type: "address_invalid", description: "Falta número de casa", at: new Date("2026-12-17T13:00:00Z"), resolved: false },
      ],
    });
    expect(events.map((e) => e.title)).toEqual([
      "Incidencia en #1001: dirección inválida",
      "Orden #1001 → CJ",
      "Nueva orden #1001",
    ]);
    expect(events.map((e) => e.status)).toEqual(["flagged", "running", "done"]);
  });

  it("solo cuenta como pagadas las órdenes pagadas", () => {
    expect(isPaid("PAID")).toBe(true);
    expect(isPaid("PENDING")).toBe(false);
    expect(isPaid(null)).toBe(false);
  });
});
