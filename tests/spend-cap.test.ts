import { describe, expect, it } from "vitest";
import { increaseBreaksCap, parseCap, proposeCuts } from "@/lib/risk/spend-cap";

const c = (id: string, budgetCents: number) => ({ campaignId: id, name: id, adSetId: `as-${id}`, budgetCents });

describe("proposeCuts", () => {
  it("no propone nada si los presupuestos caben en el límite", () => {
    expect(proposeCuts(50, [c("a", 3000), c("b", 2000)])).toEqual([]);
  });
  it("baja todo en la misma proporción hasta caber", () => {
    const cuts = proposeCuts(50, [c("a", 6000), c("b", 4000)]);
    expect(cuts.map((x) => [x.campaignId, x.toCents])).toEqual([
      ["a", 3000],
      ["b", 2000],
    ]);
    expect(cuts.reduce((s, x) => s + x.toCents, 0)).toBeLessThanOrEqual(5000);
  });
  it("nunca propone menos del mínimo de Meta", () => {
    expect(proposeCuts(1, [c("a", 10000), c("b", 10000)]).map((x) => x.toCents)).toEqual([100, 100]);
  });
});

describe("increaseBreaksCap", () => {
  it("bloquea una subida que pasa el límite y deja pasar las que caben", () => {
    expect(increaseBreaksCap(50, 4000, 2000, 2400)).toBe(false);
    expect(increaseBreaksCap(50, 4800, 2000, 2400)).toBe(true);
    expect(increaseBreaksCap(null, 99999, 1, 2)).toBe(false);
  });
});

describe("parseCap", () => {
  it("vacío quita el límite; montos inválidos se rechazan", () => {
    expect(parseCap("")).toEqual({ ok: true, cap: null });
    expect(parseCap("49.999")).toEqual({ ok: true, cap: 50 });
    expect(parseCap(-5).ok).toBe(false);
    expect(parseCap("abc").ok).toBe(false);
  });
});
