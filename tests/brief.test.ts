import { describe, expect, it } from "vitest";
import { briefSummary, isQuiet, type Brief } from "@/lib/brief/summary";

const fmt = (n: number) => `$${n}`;
const base: Brief = {
  storeName: "30 Deep",
  day: "2026-12-16",
  currency: "USD",
  yesterday: { orders: 0, revenue: 0, topSellers: [] },
  week: null,
  pending: { count: 0, items: [] },
  problems: [],
  openExceptions: 0,
  support: { drafts: 0, needsHuman: 0 },
  conversion: { serious: 0, worst: null },
  spendByChannel: [],
  voice: null,
};

describe("isQuiet", () => {
  it("una tienda sin nada no manda brief", () => {
    expect(isQuiet(base)).toBe(true);
  });
  it("una decisión pendiente basta para mandarlo", () => {
    expect(isQuiet({ ...base, pending: { count: 1, items: [] } })).toBe(false);
  });
});

describe("briefSummary", () => {
  it("prioriza las decisiones en el asunto", () => {
    const s = briefSummary(
      {
        ...base,
        yesterday: { orders: 3, revenue: 120, topSellers: [{ title: "Roller", units: 2, revenue: 80 }] },
        week: { revenue: 900, netProfit: 210, marginPct: 23.3 },
        pending: { count: 2, items: [] },
      },
      fmt
    );
    expect(s.title).toBe("Brief de 30 Deep: 2 decisiones esperando");
    expect(s.lines).toEqual([
      "Ayer: 3 órdenes · $120 en ventas.",
      "Más vendido: Roller (2 unidades).",
      "Utilidad neta 7 días: $210 (23.3% margen).",
      "2 decisiones esperan tu firma.",
    ]);
  });

  it("dice la verdad cuando no hubo órdenes en la semana", () => {
    const s = briefSummary({ ...base, problems: ["Meta Ads Agent: falló"] }, fmt);
    expect(s.title).toBe("Brief de 30 Deep: revisar problemas");
    expect(s.lines).toContain("Utilidad 7 días: sin órdenes en la semana.");
    expect(s.lines).toContain("1 problema en las últimas 24 h.");
  });
});

describe("brief con costos faltantes", () => {
  it("avisa que la utilidad está inflada", () => {
    const week = { revenue: 240, netProfit: 232, marginPct: 96.5, missingCostUnits: 5 };
    expect(briefSummary({ ...base, week }, fmt).lines).toContain("5 unidades vendidas no tienen costo cargado: la utilidad real es menor.");
  });
});

describe("brief con soporte", () => {
  it("un borrador pendiente basta para mandar el brief", () => {
    const b = { ...base, support: { drafts: 2, needsHuman: 1 } };
    expect(isQuiet(b)).toBe(false);
    expect(briefSummary(b, fmt).lines).toContain("2 respuestas a clientes esperan tu revisión.");
  });
});
