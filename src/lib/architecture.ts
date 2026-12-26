// Estado real de cada agente de la página de Arquitectura. Pura: la página consulta las conexiones
// y aquí se decide. Un agente solo sale "en vivo" si su código existe y lo que necesita está puesto.

export type Need = "shopify" | "meta" | "cj" | "claude" | "alertWebhook" | "supportChannel" | "nightly";
export type Signals = Record<Need, boolean>;

export type AgentStatus =
  | { status: "live" | "partial" | "missing" | "soon"; needs: [] }
  | { status: "connect"; needs: Need[] };

/** `needs` = construido; "partial" = solo una parte; "missing" = sin código; "soon" = en el roadmap. */
type Rule = Need[] | "partial" | "missing" | "soon";

export const AGENT_RULES = {
  "Command Agent": ["claude"],
  "Task Manager Agent": ["nightly"],
  "Approval Agent": [],
  "Alert Inbox": ["alertWebhook"],
  "BA Agent": ["claude"],
  "Attribution Agent": ["shopify", "meta"],
  "Forecast Agent": ["shopify"],
  "Anomaly Agent": ["shopify", "nightly"],
  "Demand Agent": ["shopify"],
  "P3 Agent": "soon",
  "Trend Agent": "missing",
  "Competitor Agent": "partial", // se cargan a mano
  "P&L Agent": ["shopify"],
  "Pricing Agent": "partial", // propone, no aplica precios en Shopify
  "Positioning Agent": ["claude", "shopify"],
  "Offer Builder Agent": ["shopify"],
  "Supplier Finder": ["cj"],
  "Supplier Scoring": "missing",
  "QC Agent": ["shopify"],
  "Negotiation Agent": ["shopify"],
  "Inventory Agent": ["shopify"],
  "Creative Strategist": ["claude"],
  "Hook Agent": ["claude"],
  "UGC Agent": "soon",
  "Ad Creative Agent": "soon",
  "Meta Ads Agent": ["meta"],
  "TikTok Ads Agent": "soon",
  "Google Ads Agent": "soon",
  "Social Agent": "missing",
  "Email Agent": "partial", // solo avisos del sistema, sin campañas
  "SEO Agent": ["shopify"],
  "Store Agent": ["shopify"],
  "CRO Agent": ["shopify"],
  "UX Agent": ["shopify"],
  "A/B Testing Agent": "soon",
  "Support Agent": ["claude", "supportChannel"],
  "Review Agent": ["claude"], // reseñas importadas por CSV
  "Retention Agent": ["shopify"],
  "Order Agent": ["shopify"],
  "Fulfillment Agent": ["shopify", "cj"],
  "Tracking Agent": ["cj"], // el número de rastreo llega con la sincronización de CJ
  "Returns Agent": ["shopify"],
  "Finance Agent": ["shopify"],
  "Cash Flow Agent": "soon",
  "Kreipt Agent": "soon",
  "Fraud Agent": ["shopify"],
  "Chargeback Agent": ["shopify"],
  "Compliance Agent": ["shopify"],
  "Spend Guard Agent": ["meta"],
} satisfies Record<string, Rule>;

export type AgentName = keyof typeof AGENT_RULES;

export function agentStatus(name: AgentName, signals: Signals): AgentStatus {
  const rule: Rule = AGENT_RULES[name];
  if (typeof rule === "string") return { status: rule, needs: [] };
  const needs = rule.filter((n) => !signals[n]);
  return needs.length ? { status: "connect", needs } : { status: "live", needs: [] };
}
