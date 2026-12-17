// El brief de la mañana: tipo y resumen de una línea. Puro (sin base de datos) para poder probarlo.

export type BriefSeller = { title: string; units: number; revenue: number };

export type Brief = {
  storeName: string;
  /** Día cubierto, YYYY-MM-DD en UTC (igual que DailyFinancialMetric). */
  day: string;
  currency: string;
  yesterday: { orders: number; revenue: number; topSellers: BriefSeller[] };
  /** Utilidad de 7 días; null si aún no hay días cerrados (sin filas de DailyFinancialMetric). */
  week: { revenue: number; netProfit: number; marginPct: number | null } | null;
  pending: { count: number; items: { id: string; title: string; description: string; priority: string; actionType: string }[] };
  /** Errores de las últimas 24 h, ya en texto legible (sin metadata cruda). */
  problems: string[];
  openExceptions: number;
};

/** Sin ventas, sin decisiones y sin problemas: no vale la pena mandar nada. */
export function isQuiet(b: Brief): boolean {
  return b.yesterday.orders === 0 && b.pending.count === 0 && b.problems.length === 0 && b.openExceptions === 0;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function briefSummary(b: Brief, fmt: (n: number) => string): { title: string; lines: string[] } {
  const lines: string[] = [];

  lines.push(
    b.yesterday.orders === 0
      ? "Ayer: sin ventas."
      : `Ayer: ${plural(b.yesterday.orders, "orden", "órdenes")} · ${fmt(b.yesterday.revenue)} en ventas.`
  );
  if (b.yesterday.topSellers[0]) {
    const top = b.yesterday.topSellers[0];
    lines.push(`Más vendido: ${top.title} (${plural(top.units, "unidad", "unidades")}).`);
  }
  lines.push(
    b.week
      ? `Utilidad neta 7 días: ${fmt(b.week.netProfit)}${b.week.marginPct === null ? "" : ` (${b.week.marginPct}% margen)`}.`
      : "Utilidad 7 días: aún sin días cerrados."
  );
  if (b.pending.count > 0) lines.push(`${plural(b.pending.count, "decisión espera", "decisiones esperan")} tu firma.`);
  if (b.problems.length > 0) lines.push(`${plural(b.problems.length, "problema", "problemas")} en las últimas 24 h.`);
  if (b.openExceptions > 0) lines.push(`${plural(b.openExceptions, "incidencia abierta", "incidencias abiertas")} en pedidos.`);

  const head =
    b.pending.count > 0
      ? `${plural(b.pending.count, "decisión", "decisiones")} esperando`
      : b.problems.length > 0
        ? "revisar problemas"
        : b.yesterday.orders > 0
          ? `${fmt(b.yesterday.revenue)} ayer`
          : "todo en calma";

  return { title: `Brief de ${b.storeName}: ${head}`, lines };
}
