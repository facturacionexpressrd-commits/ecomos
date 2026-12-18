import { describe, expect, it } from "vitest";
import { tickerItems, type TickerInput } from "@/lib/live-status";

const base: TickerInput = {
  shopifyStatus: "connected",
  metaConnected: false,
  activeCampaigns: 0,
  pendingApprovals: 0,
  openExceptions: 0,
  nightly: null,
  missingPermissions: false,
};

describe("tickerItems", () => {
  it("una tienda recién conectada dice la verdad, sin números inventados", () => {
    expect(tickerItems(base).map((i) => i.label)).toEqual([
      "Shopify · conectado",
      "Meta · sin conectar",
      "Sin decisiones pendientes",
      "Pedidos · sin incidencias",
      "Trabajo de las 7:00 · sin corridas aún",
    ]);
  });

  it("marca en rojo lo que está roto y avisa de permisos faltantes", () => {
    const items = tickerItems({ ...base, shopifyStatus: "error", openExceptions: 2, missingPermissions: true, nightly: { hoursAgo: 50, ok: true } });
    expect(items).toContainEqual({ tone: "red", label: "Shopify · error de sincronización" });
    expect(items).toContainEqual({ tone: "amber", label: "Shopify · faltan permisos de clientes" });
    expect(items).toContainEqual({ tone: "red", label: "Pedidos · 2 incidencias" });
    expect(items).toContainEqual({ tone: "red", label: "Trabajo de las 7:00 · no corre hace 50 h" });
  });

  it("cuenta campañas y decisiones reales", () => {
    const items = tickerItems({ ...base, metaConnected: true, activeCampaigns: 1, pendingApprovals: 3, nightly: { hoursAgo: 3, ok: true } });
    expect(items.map((i) => i.label)).toContain("Meta · 1 campaña activa");
    expect(items.map((i) => i.label)).toContain("3 decisiones esperando");
    expect(items.map((i) => i.label)).toContain("Trabajo de las 7:00 · sin fallas");
  });
});
