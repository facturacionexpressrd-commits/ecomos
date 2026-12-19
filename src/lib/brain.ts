// Estado real de El Cerebro: decide, a partir de conteos y conexiones de la tienda, qué módulo está
// en vivo, cuál necesita configuración y cuál aún no existe en EcomOS — y por qué. Función pura:
// la página consulta, aquí solo se decide.

export type ModuleState = "live" | "setup" | "soon";

export type BrainInput = {
  shopifyConnected: boolean;
  metaConnected: boolean;
  cjConnected: boolean;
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
  spendCapSet: boolean;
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

const s = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function brainModules(i: BrainInput): BrainModule[] {
  return [
    {
      label: "Investigación",
      agents: 4,
      state: i.watchlist > 0 ? "live" : "setup",
      reason: i.watchlist > 0 ? s(i.watchlist, "producto vigilado", "productos vigilados") : "Guarda productos desde Investigación",
      href: "/dashboard/research",
    },
    {
      label: "Producto y Oferta",
      agents: 4,
      state: i.products > 0 ? "live" : "setup",
      reason: i.products > 0 ? s(i.products, "producto sincronizado", "productos sincronizados") : "Conecta Shopify para traer el catálogo",
      href: "/dashboard/products",
    },
    {
      label: "Suministro",
      agents: 5,
      state: i.cjConnected ? "live" : "setup",
      reason: i.cjConnected ? "CJ conectado" : "Conecta CJ en Integraciones",
      href: "/dashboard/integrations",
    },
    {
      label: "Estudio Creativo",
      agents: 4,
      state: !i.aiConfigured ? "setup" : i.ideas30d > 0 ? "live" : "setup",
      reason: !i.aiConfigured
        ? "Falta la clave de IA (ANTHROPIC_API_KEY)"
        : i.ideas30d > 0
          ? s(i.ideas30d, "idea en 30 días", "ideas en 30 días")
          : "Genera las primeras ideas",
      href: "/dashboard/estudio-creativo",
    },
    {
      label: "Marketing",
      agents: 6,
      state: i.metaConnected || i.otherSpendDays7d > 0 ? "live" : "setup",
      reason: i.metaConnected
        ? i.otherSpendDays7d > 0
          ? "Meta conectado + otros canales cargados"
          : "Meta conectado"
        : i.otherSpendDays7d > 0
          ? "Pauta de TikTok/Google cargada; Meta sin conectar"
          : "Conecta Meta o carga pauta en Canales",
      href: i.metaConnected ? "/dashboard/meta/campaigns" : "/dashboard/canales",
    },
    {
      label: "Comercio / CRO",
      agents: 4,
      state: i.products > 0 ? "live" : "setup",
      reason: i.products > 0 ? "Agente de conversión revisando el catálogo" : "Necesita productos sincronizados",
      href: "/dashboard/conversion",
    },
    {
      label: "Clientes",
      agents: 3,
      state: i.customers > 0 || i.supportTickets30d > 0 || i.reviews > 0 ? "live" : "setup",
      reason:
        i.supportTickets30d > 0
          ? `${s(i.supportTickets30d, "conversación de soporte", "conversaciones de soporte")} en 30 días`
          : i.reviews > 0
            ? s(i.reviews, "reseña importada", "reseñas importadas")
            : i.customers > 0
              ? s(i.customers, "cliente", "clientes")
              : "Conecta correo/WhatsApp de soporte o importa reseñas",
      href: i.supportTickets30d > 0 || i.customers === 0 ? "/dashboard/soporte" : "/dashboard/customers",
    },
    {
      label: "Operaciones",
      agents: 4,
      state: i.orders7d > 0 ? "live" : "setup",
      reason: i.orders7d > 0 ? s(i.orders7d, "orden esta semana", "órdenes esta semana") : i.shopifyConnected ? "Sin órdenes esta semana" : "Conecta Shopify",
      href: "/dashboard/operations",
    },
    {
      label: "Finanzas",
      agents: 4,
      state: i.metricDays7d > 0 ? "live" : "setup",
      reason: i.metricDays7d > 0 ? s(i.metricDays7d, "día cerrado esta semana", "días cerrados esta semana") : "El P&L se llena con las primeras ventas",
      href: "/dashboard/finanzas",
    },
    {
      label: "Inteligencia",
      agents: 6,
      state: i.metaSpendDays7d > 0 || i.competitors > 0 ? "live" : "setup",
      reason:
        i.metaSpendDays7d > 0
          ? "Atribución con gasto de Meta de esta semana"
          : i.competitors > 0
            ? s(i.competitors, "competidor vigilado", "competidores vigilados")
            : "Agrega competidores o conecta Meta",
      href: "/dashboard/competitors",
    },
    {
      label: "Riesgo",
      agents: 4,
      state: i.spendCapSet ? "live" : "setup",
      reason: i.spendCapSet ? "Spend Guard vigilando el límite diario de pauta" : "Pon un límite diario de pauta en Finanzas",
      href: "/dashboard/finanzas",
    },
    {
      label: "Datos",
      agents: 4,
      state: i.auditEvents7d > 0 ? "live" : "setup",
      reason: i.auditEvents7d > 0 ? s(i.auditEvents7d, "evento esta semana", "eventos esta semana") : "Sin actividad esta semana",
      href: "/dashboard/actividad",
    },
  ];
}

export type NightlyState = { state: "ok" | "failed" | "stale" | "never"; hoursAgo: number | null };

/** El trabajo corre una vez al día (7:00 RD): más de 26 h sin fila significa que se saltó una corrida. */
export function nightlyState(last: { at: Date; ok: boolean } | null, now: Date): NightlyState {
  if (!last) return { state: "never", hoursAgo: null };
  const hoursAgo = Math.floor((now.getTime() - last.at.getTime()) / 3_600_000);
  if (hoursAgo > 26) return { state: "stale", hoursAgo };
  return { state: last.ok ? "ok" : "failed", hoursAgo };
}
