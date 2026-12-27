// El brief de la mañana: tipo y resumen de una línea. Puro (sin base de datos) para poder probarlo.

import { CHANNEL_LABEL } from "@/lib/finance/ad-spend";
import { makeT, type MessageKey, type T } from "@/lib/i18n";

export type BriefSeller = { title: string; units: number; revenue: number };

export type Brief = {
  storeName: string;
  /** Día cubierto, YYYY-MM-DD en hora de RD (igual que DailyFinancialMetric). */
  day: string;
  currency: string;
  yesterday: { orders: number; revenue: number; topSellers: BriefSeller[] };
  /** Utilidad de 7 días; null si no hubo órdenes. missingCostUnits: vendidas sin costo cargado. */
  week: { revenue: number; netProfit: number; marginPct: number | null; missingCostUnits?: number } | null;
  pending: { count: number; items: { id: string; title: string; description: string; priority: string; actionType: string }[] };
  /** Errores de las últimas 24 h, ya en texto legible (sin metadata cruda). */
  problems: string[];
  openExceptions: number;
  /** Bandeja de soporte: borradores esperando envío y cuántos los decide una persona. */
  support: { drafts: number; needsHuman: number };
  /** Productos con problemas graves de conversión y el peor puntuado. */
  conversion: { serious: number; worst: { title: string; score: number } | null };
  /** Pauta de 7 días por canal (Meta, TikTok, Google…). */
  spendByChannel: { channel: string; spend: number }[];
  /** Último análisis de Voz del cliente (si es de los últimos 7 días). */
  voice: { summary: string; topComplaint: string | null } | null;
};

/** Sin ventas, sin decisiones y sin problemas: no vale la pena mandar nada. */
export function isQuiet(b: Brief): boolean {
  return b.yesterday.orders === 0 && b.pending.count === 0 && b.problems.length === 0 && b.openExceptions === 0 && b.support.drafts === 0;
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
  if (b.week?.missingCostUnits) lines.push(count(b.week.missingCostUnits, "brief.noCostOne", "brief.noCostMany"));
  if (b.pending.count > 0) lines.push(count(b.pending.count, "brief.waitOne", "brief.waitMany"));
  if (b.problems.length > 0) lines.push(count(b.problems.length, "brief.problemOne", "brief.problemMany"));
  if (b.openExceptions > 0) lines.push(count(b.openExceptions, "brief.issueOne", "brief.issueMany"));
  if (b.support.drafts > 0) lines.push(count(b.support.drafts, "brief.draftOne", "brief.draftMany"));
  if (b.support.needsHuman > 0) lines.push(count(b.support.needsHuman, "brief.humanOne", "brief.humanMany"));
  if (b.conversion.serious > 0) lines.push(count(b.conversion.serious, "brief.seriousOne", "brief.seriousMany"));
  if (b.conversion.worst) lines.push(t("brief.worst", { title: b.conversion.worst.title, score: b.conversion.worst.score }));
  const other = b.spendByChannel.filter((c) => c.channel !== "meta" && c.spend > 0);
  if (other.length > 0) {
    const channels = other.map((c) => `${CHANNEL_LABEL[c.channel] ?? c.channel} ${fmt(c.spend)}`).join(" · ");
    lines.push(t("brief.otherSpend", { channels }));
  }
  if (b.voice?.topComplaint) lines.push(t("brief.complaint", { theme: b.voice.topComplaint }));

  const head =
    b.pending.count > 0
      ? count(b.pending.count, "brief.headOne", "brief.headMany")
      : b.problems.length > 0
        ? t("brief.headProblems")
        : b.support.drafts > 0
          ? count(b.support.drafts, "brief.headDraftOne", "brief.headDraftMany")
          : b.yesterday.orders > 0
          ? t("brief.headSales", { revenue: fmt(b.yesterday.revenue) })
          : t("brief.headCalm");

  return { title: t("brief.title", { store: b.storeName, head }), lines };
}
