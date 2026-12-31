// Traduce filas de AuditLog a líneas legibles para /dashboard/actividad.
//
// Solo se leen campos de metadata conocidos y seguros (conteos, estados, títulos de producto).
// Nunca se muestra metadata cruda: algunas acciones guardan correos (invitation.created).

import { makeT, type T } from "@/lib/i18n";
import { readNightly } from "@/lib/jobs/nightly-status";

export type ActivityStatus = "auto" | "persona" | "aprobado" | "rechazado" | "error";
export type ActivityModule =
  | "Cerebro"
  | "Marketing"
  | "Operaciones"
  | "Atención al cliente"
  | "Producto"
  | "Inteligencia"
  | "Integraciones"
  | "Equipo";

export const ACTIVITY_MODULES: ActivityModule[] = [
  "Cerebro",
  "Marketing",
  "Operaciones",
  "Atención al cliente",
  "Producto",
  "Inteligencia",
  "Integraciones",
  "Equipo",
];

export type ActivityLine = {
  agent: string;
  module: ActivityModule;
  text: string;
  status: ActivityStatus;
};

type Meta = Record<string, unknown>;
const num = (m: Meta, k: string): number | null => (typeof m[k] === "number" ? (m[k] as number) : null);
const str = (m: Meta, k: string): string | null => (typeof m[k] === "string" ? (m[k] as string) : null);
const arr = (m: Meta, k: string): unknown[] => (Array.isArray(m[k]) ? (m[k] as unknown[]) : []);

export function describeActivity(row: { action: string; metadata: unknown; userId: string | null }, t: T = makeT("es")): ActivityLine {
  const m: Meta = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? (row.metadata as Meta) : {};
  const who: ActivityStatus = row.userId ? "persona" : "auto";

  switch (row.action) {
    case "agent.chat": {
      const tools = arr(m, "tools").length;
      return {
        agent: t("act.aiAgent"),
        module: "Cerebro",
        text: tools > 0 ? t("act.answeredTools", { count: tools }) : t("act.answered"),
        status: "auto",
      };
    }
    case "approval.requested":
      return { agent: "EcomOS Operator", module: "Cerebro", text: t("act.requested"), status: "persona" };
    case "approval.decided": {
      const decision = str(m, "decision");
      const outcome = str(m, "outcome");
      const type = str(m, "actionType") ?? t("act.action");
      const label =
        type === "budget_update"
          ? t("act.budget")
          : type === "campaign_launch"
            ? t("act.launch")
            : type === "creative_approval"
              ? t("act.creative")
              : type === "support_escalation"
                ? t("act.supportCase")
                : type === "campaign_pause"
                  ? t("act.pause")
                  : type === "cost_update"
                    ? t("act.costChange")
                    : type;
      if (outcome === "failed") return { agent: "Approval Agent", module: "Cerebro", text: t("act.execFailed", { label }), status: "error" };
      if (decision === "rejected") return { agent: "Approval Agent", module: "Cerebro", text: t("act.rejected", { label }), status: "rechazado" };
      return {
        agent: "Approval Agent",
        module: "Cerebro",
        text: outcome === "completed" ? t("act.applied", { label }) : t("act.approved", { label }),
        status: "aprobado",
      };
    }
    case "risk.spend_cap_updated": {
      const cap = num(m, "cap");
      return {
        agent: "Spend Guard",
        module: "Inteligencia",
        text: cap !== null ? t("act.capSet", { cap: cap.toFixed(2) }) : t("act.capRemoved"),
        status: who,
      };
    }
    case "support.received": {
      const human = m.needsHuman === true;
      const intents: Record<string, string> = {
        where_is_my_order: t("act.iWhere"),
        refund: t("act.iRefund"),
        return: t("act.iReturn"),
        cancel: t("act.iCancel"),
        address_change: t("act.iAddress"),
        complaint: t("act.iComplaint"),
        product_question: t("act.iProduct"),
      };
      const what = intents[str(m, "intent") ?? ""] ?? t("act.iMessage");
      return {
        agent: "Customer Service Agent",
        module: "Atención al cliente",
        text: human ? t("act.custHuman", { what }) : t("act.custAuto", { what }),
        status: human ? "persona" : "auto",
      };
    }
    case "ad_spend.imported": {
      const days = num(m, "days");
      const ch: Record<string, string> = { tiktok: "TikTok", google: "Google Ads", otro: t("act.otherChannel") };
      return { agent: "Media Buyer Agent", module: "Marketing", text: t("act.spendImported", { count: days ?? "?", channel: ch[str(m, "channel") ?? ""] ?? t("act.otherChannel") }), status: who };
    }
    case "reviews.imported": {
      const n = num(m, "count");
      return { agent: "Voice of Customer Agent", module: "Marketing", text: t("act.reviews", { count: n ?? "?" }), status: who };
    }
    case "positioning.requested":
      return { agent: "Positioning Agent", module: "Producto", text: t("act.positioning", { title: str(m, "productTitle") ?? "—" }), status: who };
    case "draft.requested": {
      const agent = m.kind === "email" ? "Email Agent" : m.kind === "ugc" ? "UGC Agent" : "Social Agent";
      return { agent, module: "Marketing", text: t("act.draft", { title: str(m, "productTitle") ?? "—" }), status: who };
    }
    case "scan.requested": {
      const name = str(m, "competitor");
      return name
        ? { agent: "Competitor Agent", module: "Inteligencia", text: t("act.scanCompetitor", { name }), status: who }
        : { agent: "Trend Agent", module: "Inteligencia", text: t("act.scanTrends"), status: who };
    }
    case "cash.updated":
      return { agent: "Cash Flow Agent", module: "Inteligencia", text: t("act.cash"), status: who };
    case "voice.analyzed":
      return { agent: "Voice of Customer Agent", module: "Marketing", text: t("act.voice"), status: who };
    case "whatsapp.connected":
      return { agent: "Customer Service Agent", module: "Integraciones", text: t("act.waConnected"), status: who };
    case "support.sent":
      return { agent: "Customer Service Agent", module: "Atención al cliente", text: t("act.sent"), status: who };
    case "anomaly.detected": {
      const type = str(m, "type") ?? "";
      const spend = type === "spend_spike" || type === "spend_no_sales" || type === "over_cap";
      return {
        agent: spend ? "Spend Guard" : "Anomaly Agent",
        module: "Inteligencia",
        text: str(m, "message") ?? t("act.anomaly"),
        status: str(m, "severity") === "info" ? "auto" : "error",
      };
    }
    case "shopify.orders_checked": {
      const missing = num(m, "missing") ?? 0;
      const extra = num(m, "extra") ?? 0;
      const vars = { ecomos: num(m, "ecomos") ?? "?", shopify: num(m, "shopify") ?? "?" };
      return {
        agent: "Store Agent",
        module: "Integraciones",
        text: missing > 0 ? t("act.ordersMissing", { ...vars, count: missing }) : extra > 0 ? t("act.ordersExtra", { ...vars, count: extra }) : t("act.ordersOk", vars),
        status: missing > 0 ? "error" : "auto",
      };
    }
    case "shopify.access_denied": {
      const names: Record<string, string> = { customers: t("act.rCustomers"), orders: t("act.rOrders"), products: t("act.rProducts") };
      const list = arr(m, "resources")
        .map((r) => (typeof r === "string" ? (names[r] ?? r) : null))
        .filter((r): r is string => !!r);
      return {
        agent: "Store Agent",
        module: "Integraciones",
        text: t("act.denied", { list: list.length ? list.join(", ") : t("act.someData") }),
        status: "error",
      };
    }
    case "nightly.completed": {
      const { ok, issues } = readNightly(m);
      return {
        agent: "Task Manager Agent",
        module: "Cerebro",
        text: ok ? t("act.nightOk") : issues[0] === "token" ? t("act.nightToken") : t("act.nightFail"),
        status: ok ? "auto" : "error",
      };
    }
    case "creative.submitted":
      return { agent: "Creative Strategist", module: "Marketing", text: t("act.ideaSent"), status: who };
    case "meta_sync_completed": {
      const errors = arr(m, "errors").length;
      const created = num(m, "campaignsCreated") ?? 0;
      const updated = num(m, "campaignsUpdated") ?? 0;
      return {
        agent: "Meta Ads Agent",
        module: "Marketing",
        text:
          errors > 0
            ? t(errors === 1 ? "act.metaError" : "act.metaErrors", { count: errors })
            : t("act.metaSynced", { created, updated }),
        status: errors > 0 ? "error" : "auto",
      };
    }
    case "meta_spend_rollup_completed":
      return { agent: "Attribution Agent", module: "Inteligencia", text: t("act.rollup"), status: "auto" };
    case "order_attribution_run":
      return { agent: "Attribution Agent", module: "Inteligencia", text: t("act.attributed"), status: who };
    case "meta_campaign_created":
      return { agent: "Meta Ads Agent", module: "Marketing", text: t("act.campCreated"), status: who };
    case "meta_campaign_duplicated":
      return { agent: "Meta Ads Agent", module: "Marketing", text: t("act.campDup"), status: who };
    case "meta_campaign_activated":
      return { agent: "Meta Ads Agent", module: "Marketing", text: t("act.campOn"), status: who };
    case "meta_campaign_paused":
      return { agent: "Meta Ads Agent", module: "Marketing", text: t("act.campOff"), status: who };
    case "meta_campaign_deleted":
      return { agent: "Meta Ads Agent", module: "Marketing", text: t("act.campDel"), status: who };
    case "meta_campaign_budget_updated": {
      const cents = num(m, "dailyBudgetCents");
      return {
        agent: "Meta Ads Agent",
        module: "Marketing",
        text: cents !== null ? t("act.budgetSet", { amount: (cents / 100).toFixed(2) }) : t("act.budgetChanged"),
        status: who,
      };
    }
    case "meta_adset_created":
      return { agent: "Meta Ads Agent", module: "Marketing", text: t("act.adset"), status: who };
    case "supplier_order_created": {
      const items = num(m, "items");
      return {
        agent: "Fulfillment Agent",
        module: "Operaciones",
        text: items !== null ? t("act.cjItems", { count: items }) : t("act.cj"),
        status: who,
      };
    }
    case "purchase.created":
      return { agent: "Supplier Finder", module: "Operaciones", text: t("act.buyCreated", { number: num(m, "number") ?? "?", count: num(m, "units") ?? "?" }), status: who };
    case "purchase.received":
      return { agent: "Fulfillment Agent", module: "Operaciones", text: t("act.buyReceived", { number: num(m, "number") ?? "?", count: num(m, "units") ?? "?" }), status: who };
    case "purchase.cancelled":
      return { agent: "Supplier Finder", module: "Operaciones", text: t("act.buyCancelled", { number: num(m, "number") ?? "?" }), status: who };
    case "order.dispatched":
      return { agent: "Fulfillment Agent", module: "Operaciones", text: t("act.dispatched", { count: num(m, "count") ?? "?" }), status: who };
    case "supplier_link_created":
      return { agent: "Supplier Finder", module: "Operaciones", text: t("act.cjLink"), status: who };
    case "variant_cost_updated": {
      const count = num(m, "count");
      return {
        agent: "P&L Agent",
        module: "Producto",
        text: count && count > 1 ? t("act.costMany", { count }) : t("act.costOne"),
        status: who,
      };
    }
    case "product_deleted": {
      const title = str(m, "title");
      return { agent: "Store Agent", module: "Producto", text: title ? t("act.productDeleted", { title }) : t("act.productDeletedAny"), status: who };
    }
    case "store.connected":
      return { agent: "Store Agent", module: "Integraciones", text: t("act.storeOn"), status: who };
    case "meta_account_connected":
      return { agent: "Meta Ads Agent", module: "Integraciones", text: t("act.metaOn"), status: who };
    case "meta_account_disconnected":
      return { agent: "Meta Ads Agent", module: "Integraciones", text: t("act.metaOff"), status: who };
    case "supplier_connected":
      return { agent: "Supplier Finder", module: "Integraciones", text: t("act.cjOn"), status: who };
    case "invitation.created":
      return { agent: t("module.team"), module: "Equipo", text: t("act.invited"), status: who };
    case "invitation.accepted":
      return { agent: t("module.team"), module: "Equipo", text: t("act.accepted"), status: who };
    case "workspace.created":
      return { agent: t("module.team"), module: "Equipo", text: t("act.workspace"), status: who };
    default:
      return { agent: t("act.system"), module: "Cerebro", text: row.action.replace(/[._]/g, " "), status: who };
  }
}
