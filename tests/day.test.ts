import { beforeEach, describe, expect, it, vi } from "vitest";
import { calendarDay, dayKey, dayStart } from "@/lib/day";

const orders = [
  { placedAt: new Date("2026-12-26T01:30:00Z"), total: 50 }, // 9:30 p. m. del 25
  { placedAt: new Date("2026-12-26T15:00:00Z"), total: 30 }, // 11:00 a. m. del 26
];
const saved = new Map<string, number>();
let existing: string[] = [];
const n = (v: number) => ({ toNumber: () => v });
vi.mock("@/lib/db", () => ({
  prisma: {
    store: { findUniqueOrThrow: async () => ({ paymentFeePercent: n(0), paymentFeeFixed: n(0) }) },
    order: {
      findMany: async ({ where: { placedAt: r } }: { where: { placedAt: { gte: Date; lt?: Date } } }) =>
        orders
          .filter((o) => o.placedAt >= r.gte && (!r.lt || o.placedAt < r.lt))
          .map((o) => ({ placedAt: o.placedAt, totalPrice: n(o.total), refunds: [], transactions: [], lineItems: [] })),
    },
    dailyFinancialMetric: {
      findMany: async () => existing.map((d) => ({ date: new Date(`${d}T00:00:00Z`) })),
      upsert: async ({ create }: { create: { date: Date; grossRevenue: number } }) => saved.set(create.date.toISOString().slice(0, 10), create.grossRevenue),
    },
  },
}));
const { rollupOrderDays } = await import("@/lib/finance/order-days");

beforeEach(() => {
  saved.clear();
  existing = [];
});

describe("día del negocio (medianoche a medianoche en RD)", () => {
  it("la noche pertenece al día que termina, no al siguiente", () => {
    expect(dayKey(new Date("2026-12-27T00:24:00Z"))).toBe("2026-12-26"); // 8:24 p. m.
    expect(dayKey(new Date("2026-12-27T03:59:59Z"))).toBe("2026-12-26");
    expect(dayKey(new Date("2026-12-27T04:00:00Z"))).toBe("2026-12-27");
  });
  it("a las 8:24 p. m. del 26, ayer es el 25", () => {
    expect(calendarDay(new Date("2026-12-27T00:24:00Z"), -1).toISOString()).toBe("2026-12-25T00:00:00.000Z");
  });
  it("cruza meses y años, y el día empieza a medianoche de RD", () => {
    expect(calendarDay(new Date("2027-01-01T12:00:00Z"), -1).toISOString()).toBe("2026-12-31T00:00:00.000Z");
    expect(dayStart(calendarDay(new Date("2026-12-26T15:00:00Z"))).toISOString()).toBe("2026-12-26T04:00:00.000Z");
  });
});

describe("rollupOrderDays", () => {
  const now = new Date("2026-12-26T16:00:00Z");
  it("cierra la venta de las 9:30 p. m. en su día", async () => {
    await rollupOrderDays("s1", now);
    expect(Object.fromEntries(saved)).toEqual({ "2026-12-25": 50, "2026-12-26": 30 });
  });
  it("corrige una fila vieja que se quedó sin órdenes, para no contarlas dos veces", async () => {
    existing = ["2026-12-24"];
    await rollupOrderDays("s1", now);
    expect(saved.get("2026-12-24")).toBe(0);
    expect([...saved.values()].reduce((a, b) => a + b, 0)).toBe(80);
  });
});
