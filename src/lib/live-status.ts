// Barra de estado de los módulos (LiveTicker) con el estado REAL de la tienda. Pura: la página
// consulta y aquí se decide el texto y el color de cada punto. Nada de números inventados.

export type TickerTone = "lime" | "amber" | "sky" | "pink" | "red";
export type TickerItem = { tone: TickerTone; label: string };

export type TickerInput = {
  shopifyStatus: "connected" | "error" | "pending" | "disconnected" | null;
  metaConnected: boolean;
  activeCampaigns: number;
  pendingApprovals: number;
  openExceptions: number;
  /** Última corrida del trabajo nocturno, o null si nunca corrió. */
  nightly: { hoursAgo: number; ok: boolean } | null;
  /** Shopify negó parte de los datos en las últimas 48 h. */
  missingPermissions: boolean;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function tickerItems(i: TickerInput): TickerItem[] {
  const items: TickerItem[] = [];

  if (i.shopifyStatus === "connected") items.push({ tone: "lime", label: "Shopify · conectado" });
  else if (i.shopifyStatus === "error") items.push({ tone: "red", label: "Shopify · error de sincronización" });
  else items.push({ tone: "amber", label: "Shopify · sin conectar" });

  if (i.missingPermissions) items.push({ tone: "amber", label: "Shopify · faltan permisos de clientes" });

  items.push(
    i.metaConnected
      ? { tone: i.activeCampaigns > 0 ? "sky" : "amber", label: `Meta · ${plural(i.activeCampaigns, "campaña activa", "campañas activas")}` }
      : { tone: "amber", label: "Meta · sin conectar" }
  );

  items.push(
    i.pendingApprovals > 0
      ? { tone: "pink", label: plural(i.pendingApprovals, "decisión esperando", "decisiones esperando") }
      : { tone: "lime", label: "Sin decisiones pendientes" }
  );

  items.push(
    i.openExceptions > 0
      ? { tone: "red", label: `Pedidos · ${plural(i.openExceptions, "incidencia", "incidencias")}` }
      : { tone: "lime", label: "Pedidos · sin incidencias" }
  );

  if (!i.nightly) items.push({ tone: "amber", label: "Trabajo de las 7:00 · sin corridas aún" });
  else if (i.nightly.hoursAgo > 26) items.push({ tone: "red", label: `Trabajo de las 7:00 · no corre hace ${i.nightly.hoursAgo} h` });
  else items.push(i.nightly.ok ? { tone: "lime", label: "Trabajo de las 7:00 · sin fallas" } : { tone: "red", label: "Trabajo de las 7:00 · con fallas" });

  return items;
}
