import { describe, expect, it } from "vitest";
import { brainModules, nightlyState, type BrainInput } from "@/lib/brain";

const empty: BrainInput = {
  shopifyConnected: false,
  metaConnected: false,
  cjConnected: false,
  aiConfigured: false,
  products: 0,
  orders7d: 0,
  metricDays7d: 0,
  metaSpendDays7d: 0,
  customers: 0,
  watchlist: 0,
  ideas30d: 0,
  auditEvents7d: 0,
  otherSpendDays7d: 0,
  supportTickets30d: 0,
  reviews: 0,
  competitors: 0,
};

const byLabel = (input: BrainInput) => new Map(brainModules(input).map((m) => [m.label, m]));

describe("brainModules", () => {
  it("una tienda vacía no muestra nada en vivo", () => {
    const states = brainModules(empty).map((m) => m.state);
    expect(states).not.toContain("live");
    expect(states).not.toContain("soon");
    expect(brainModules(empty)).toHaveLength(12);
  });

  it("Suministro vive con proveedores propios, sin CJ", () => {
    expect(byLabel({ ...empty, vendors: 2 }).get("Suministro")).toMatchObject({ state: "live", href: "/dashboard/compras" });
    expect(byLabel({ ...empty, cjConnected: true }).get("Suministro")?.state).toBe("live");
  });

  it("Estudio Creativo exige la clave de IA antes que las ideas", () => {
    const m = byLabel({ ...empty, ideas30d: 5 }).get("Estudio Creativo")!;
    expect(m.state).toBe("setup");
    expect(m.reason).toContain("ANTHROPIC_API_KEY");
    expect(byLabel({ ...empty, aiConfigured: true, ideas30d: 5 }).get("Estudio Creativo")!.state).toBe("live");
  });

  it("los datos reales encienden cada módulo con su motivo", () => {
    const m = byLabel({ ...empty, shopifyConnected: true, products: 17, orders7d: 1, metaConnected: true });
    expect(m.get("Producto y Oferta")).toMatchObject({ state: "live", reason: "17 productos sincronizados" });
    expect(m.get("Operaciones")).toMatchObject({ state: "live", reason: "1 orden esta semana" });
    expect(m.get("Marketing")!.state).toBe("live");
  });
});

describe("nightlyState", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  it("distingue nunca, al día, con fallas y atrasado", () => {
    expect(nightlyState(null, now).state).toBe("never");
    expect(nightlyState({ at: new Date("2026-12-17T06:00:00Z"), ok: true }, now)).toEqual({ state: "ok", hoursAgo: 6 });
    expect(nightlyState({ at: new Date("2026-12-17T06:00:00Z"), ok: false }, now).state).toBe("failed");
    expect(nightlyState({ at: new Date("2026-12-15T06:00:00Z"), ok: true }, now).state).toBe("stale");
  });
});

describe("módulos con datos nuevos", () => {
  it("soporte, competidores y otros canales cuentan", () => {
    const m = byLabel({ ...empty, supportTickets30d: 3, competitors: 2, otherSpendDays7d: 4 });
    expect(m.get("Clientes")).toMatchObject({ state: "live", href: "/dashboard/soporte" });
    expect(m.get("Inteligencia")).toMatchObject({ state: "live", reason: "2 competidores vigilados" });
    expect(m.get("Marketing")).toMatchObject({ state: "live", href: "/dashboard/canales" });
  });
});
