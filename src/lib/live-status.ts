// Barra de estado de los módulos (LiveTicker) con el estado REAL de la tienda. Pura: la página
// consulta y aquí se decide el texto y el color de cada punto. Nada de números inventados.

import { makeT, type T } from "@/lib/i18n";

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

export function tickerItems(i: TickerInput, t: T = makeT("es")): TickerItem[] {
  const items: TickerItem[] = [];

  if (i.shopifyStatus === "connected") items.push({ tone: "lime", label: t("ticker.connected") });
  else if (i.shopifyStatus === "error") items.push({ tone: "red", label: t("ticker.syncError") });
  else items.push({ tone: "amber", label: t("ticker.notConnected") });

  if (i.missingPermissions) items.push({ tone: "amber", label: t("ticker.permissions") });

  items.push(
    i.metaConnected
      ? { tone: i.activeCampaigns > 0 ? "sky" : "amber", label: i.activeCampaigns === 1 ? t("ticker.campaignOne") : t("ticker.campaigns", { count: i.activeCampaigns }) }
      : { tone: "amber", label: t("ticker.metaOff") }
  );

  items.push(
    i.pendingApprovals > 0
      ? { tone: "pink", label: i.pendingApprovals === 1 ? t("ticker.decisionOne") : t("ticker.decisions", { count: i.pendingApprovals }) }
      : { tone: "lime", label: t("ticker.noDecisions") }
  );

  items.push(
    i.openExceptions > 0
      ? { tone: "red", label: i.openExceptions === 1 ? t("ticker.issueOne") : t("ticker.issues", { count: i.openExceptions }) }
      : { tone: "lime", label: t("ticker.noIssues") }
  );

  if (!i.nightly) items.push({ tone: "amber", label: t("ticker.nightNone") });
  else if (i.nightly.hoursAgo > 36) items.push({ tone: "red", label: t("ticker.nightStale", { hours: i.nightly.hoursAgo }) });
  else items.push(i.nightly.ok ? { tone: "lime", label: t("ticker.nightOk") } : { tone: "red", label: t("ticker.nightFail") });

  return items;
}
