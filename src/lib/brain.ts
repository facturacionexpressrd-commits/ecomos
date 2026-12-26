// Estado real de El Cerebro: decide, a partir de conteos y conexiones de la tienda, qué módulo está
// en vivo, cuál necesita configuración y cuál aún no existe en EcomOS — y por qué. Función pura:
// la página consulta, aquí solo se decide.

import { makeT, type T } from "@/lib/i18n";

export type ModuleState = "live" | "setup" | "soon";

export type BrainInput = {
  shopifyConnected: boolean;
  metaConnected: boolean;
  cjConnected: boolean;
  /** Proveedores propios activos (Compras y envíos). */
  vendors?: number;
  aiConfigured: boolean;
  products: number;
  orders7d: number;
  metricDays7d: number;
  metaSpendDays7d: number;
  customers: number;
  watchlist: number;
  ideas30d: number;
  auditEvents7d: number;
  /** Días con pauta de otros canales (TikTok, Google…) esta semana. */
  otherSpendDays7d: number;
  supportTickets30d: number;
  reviews: number;
  competitors: number;
};

export type BrainModule = {
  label: string;
  agents: number;
  state: ModuleState;
  /** Una línea: qué tiene o qué falta. */
  reason: string;
  href?: string;
};

export function brainModules(i: BrainInput, t: T = makeT("es")): BrainModule[] {
  return [
    {
      label: "Investigación",
      agents: 4,
      state: i.watchlist > 0 ? "live" : "setup",
      reason: i.watchlist > 0 ? t(i.watchlist === 1 ? "brain.watchOne" : "brain.watchMany", { count: i.watchlist }) : t("brain.saveProducts"),
      href: "/dashboard/research",
    },
    {
      label: "Producto y Oferta",
      agents: 4,
      state: i.products > 0 ? "live" : "setup",
      reason: i.products > 0 ? t(i.products === 1 ? "brain.productsOne" : "brain.productsMany", { count: i.products }) : t("brain.connectCatalog"),
      href: "/dashboard/products",
    },
    {
      label: "Suministro",
      agents: 5,
      state: i.cjConnected || (i.vendors ?? 0) > 0 ? "live" : "setup",
      reason: i.vendors ? t(i.vendors === 1 ? "brain.vendorOne" : "brain.vendorMany", { count: i.vendors }) : i.cjConnected ? t("brain.cjOn") : t("brain.addVendor"),
      href: "/dashboard/compras",
    },
    {
      label: "Estudio Creativo",
      agents: 4,
      state: !i.aiConfigured ? "setup" : i.ideas30d > 0 ? "live" : "setup",
      reason: !i.aiConfigured
        ? t("brain.noAiKey")
        : i.ideas30d > 0
          ? t(i.ideas30d === 1 ? "brain.ideasOne" : "brain.ideasMany", { count: i.ideas30d })
          : t("brain.firstIdeas"),
      href: "/dashboard/estudio-creativo",
    },
    {
      label: "Marketing",
      agents: 6,
      state: i.metaConnected || i.otherSpendDays7d > 0 ? "live" : "setup",
      reason: i.metaConnected
        ? t(i.otherSpendDays7d > 0 ? "brain.metaAndOther" : "brain.metaOn")
        : t(i.otherSpendDays7d > 0 ? "brain.otherOnly" : "brain.metaOff"),
      href: i.metaConnected ? "/dashboard/meta/campaigns" : "/dashboard/canales",
    },
    {
      label: "Comercio / CRO",
      agents: 4,
      state: i.products > 0 ? "live" : "setup",
      reason: i.products > 0 ? t("brain.croOn") : t("brain.needProducts"),
      href: "/dashboard/conversion",
    },
    {
      label: "Clientes",
      agents: 3,
      state: i.customers > 0 || i.supportTickets30d > 0 || i.reviews > 0 ? "live" : "setup",
      reason:
        i.supportTickets30d > 0
          ? t(i.supportTickets30d === 1 ? "brain.ticketsOne" : "brain.ticketsMany", { count: i.supportTickets30d })
          : i.reviews > 0
            ? t(i.reviews === 1 ? "brain.reviewsOne" : "brain.reviewsMany", { count: i.reviews })
            : i.customers > 0
              ? t(i.customers === 1 ? "brain.customersOne" : "brain.customersMany", { count: i.customers })
              : t("brain.noCustomers"),
      href: i.supportTickets30d > 0 || i.customers === 0 ? "/dashboard/soporte" : "/dashboard/customers",
    },
    {
      label: "Operaciones",
      agents: 4,
      state: i.orders7d > 0 ? "live" : "setup",
      reason: i.orders7d > 0 ? t(i.orders7d === 1 ? "brain.ordersOne" : "brain.ordersMany", { count: i.orders7d }) : i.shopifyConnected ? t("brain.noOrders") : t("brain.connectShopify"),
      href: "/dashboard/operations",
    },
    {
      label: "Finanzas",
      agents: 4,
      state: i.metricDays7d > 0 ? "live" : "setup",
      reason: i.metricDays7d > 0 ? t(i.metricDays7d === 1 ? "brain.daysOne" : "brain.daysMany", { count: i.metricDays7d }) : t("brain.firstSales"),
      href: "/dashboard/finanzas",
    },
    {
      label: "Inteligencia",
      agents: 6,
      state: i.metaSpendDays7d > 0 || i.competitors > 0 ? "live" : "setup",
      reason:
        i.metaSpendDays7d > 0
          ? t("brain.attrOn")
          : i.competitors > 0
            ? t(i.competitors === 1 ? "brain.competitorsOne" : "brain.competitorsMany", { count: i.competitors })
            : t("brain.attrOff"),
      href: "/dashboard/competitors",
    },
    {
      label: "Riesgo",
      agents: 4,
      state: i.products > 0 ? "live" : "setup",
      reason: i.products > 0 ? t("brain.riskOn") : t("brain.needProducts"),
      href: "/dashboard/riesgo",
    },
    {
      label: "Datos",
      agents: 4,
      state: i.auditEvents7d > 0 ? "live" : "setup",
      reason: i.auditEvents7d > 0 ? t(i.auditEvents7d === 1 ? "brain.eventsOne" : "brain.eventsMany", { count: i.auditEvents7d }) : t("brain.noActivity"),
      href: "/dashboard/actividad",
    },
  ];
}

export type NightlyState = { state: "ok" | "failed" | "stale" | "never"; hoursAgo: number | null };

/** El trabajo nocturno corre una vez al día: más de 26 h sin fila significa que se saltó una corrida. */
export function nightlyState(last: { at: Date; ok: boolean } | null, now: Date): NightlyState {
  if (!last) return { state: "never", hoursAgo: null };
  const hoursAgo = Math.floor((now.getTime() - last.at.getTime()) / 3_600_000);
  if (hoursAgo > 26) return { state: "stale", hoursAgo };
  return { state: last.ok ? "ok" : "failed", hoursAgo };
}
