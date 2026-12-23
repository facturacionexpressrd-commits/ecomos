// El brief de la mañana: tipo y resumen de una línea. Puro (sin base de datos) para poder probarlo.

import { makeT, type MessageKey, type T } from "@/lib/i18n";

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

export function briefSummary(b: Brief, fmt: (n: number) => string, t: T = makeT("es")): { title: string; lines: string[] } {
  const lines: string[] = [];
  const count = (n: number, one: MessageKey, many: MessageKey) => t(n === 1 ? one : many, { count: n });

  lines.push(
    b.yesterday.orders === 0
      ? t("brief.noSales")
      : t("brief.sales", { orders: count(b.yesterday.orders, "brief.orderOne", "brief.orderMany"), revenue: fmt(b.yesterday.revenue) })
  );
  if (b.yesterday.topSellers[0]) {
    const top = b.yesterday.topSellers[0];
    lines.push(t("brief.top", { title: top.title, units: count(top.units, "brief.unitOne", "brief.unitMany") }));
  }
  lines.push(
    b.week
      ? b.week.marginPct === null
        ? t("brief.week", { profit: fmt(b.week.netProfit) })
        : t("brief.weekMargin", { profit: fmt(b.week.netProfit), margin: b.week.marginPct })
      : t("brief.noWeek")
  );
  if (b.pending.count > 0) lines.push(count(b.pending.count, "brief.waitOne", "brief.waitMany"));
  if (b.problems.length > 0) lines.push(count(b.problems.length, "brief.problemOne", "brief.problemMany"));
  if (b.openExceptions > 0) lines.push(count(b.openExceptions, "brief.issueOne", "brief.issueMany"));

  const head =
    b.pending.count > 0
      ? count(b.pending.count, "brief.headOne", "brief.headMany")
      : b.problems.length > 0
        ? t("brief.headProblems")
        : b.yesterday.orders > 0
          ? t("brief.headSales", { revenue: fmt(b.yesterday.revenue) })
          : t("brief.headCalm");

  return { title: t("brief.title", { store: b.storeName, head }), lines };
}
