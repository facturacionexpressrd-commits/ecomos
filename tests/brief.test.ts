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

  it("dice la verdad cuando no hay días cerrados", () => {
    const s = briefSummary({ ...base, problems: ["Meta Ads Agent: falló"] }, fmt);
    expect(s.title).toBe("Brief de 30 Deep: revisar problemas");
    expect(s.lines).toContain("Utilidad 7 días: aún sin días cerrados.");
    expect(s.lines).toContain("1 problema en las últimas 24 h.");
  });
});

describe("brief con los módulos nuevos", () => {
  it("un borrador de soporte basta para mandarlo y encabeza si no hay decisiones", () => {
    const b = { ...base, support: { drafts: 2, needsHuman: 1 } };
    expect(isQuiet(b)).toBe(false);
    const s = briefSummary(b, fmt);
    expect(s.title).toBe("Brief de 30 Deep: 2 clientes esperan respuesta");
    expect(s.lines).toContain("2 respuestas a clientes esperan tu revisión (1 con reembolso, devolución o queja).");
  });
  it("menciona conversión, pauta fuera de Meta y la queja principal", () => {
    const s = briefSummary(
      {
        ...base,
        conversion: { serious: 3, worst: { title: "Carnival Tee", score: 29 } },
        spendByChannel: [{ channel: "meta", spend: 50 }, { channel: "tiktok", spend: 20 }],
        voice: { summary: "x", topComplaint: "envío lento" },
      },
      fmt,
    );
    expect(s.lines).toContain("3 productos tienen problemas graves de conversión; el peor: Carnival Tee (29/100).");
    expect(s.lines).toContain("Pauta 7 días fuera de Meta: TikTok $20.");
    expect(s.lines).toContain("Lo que más se quejan los clientes: envío lento.");
  });
  it("conversión sola no despierta el brief", () => {
    expect(isQuiet({ ...base, conversion: { serious: 5, worst: null } })).toBe(true);
  });
});

