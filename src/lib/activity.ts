// Traduce filas de AuditLog a líneas legibles para /dashboard/actividad.
//
// Solo se leen campos de metadata conocidos y seguros (conteos, estados, títulos de producto).
// Nunca se muestra metadata cruda: algunas acciones guardan correos (invitation.created).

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

export function describeActivity(row: { action: string; metadata: unknown; userId: string | null }): ActivityLine {
  const m: Meta = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? (row.metadata as Meta) : {};
  const who: ActivityStatus = row.userId ? "persona" : "auto";

  switch (row.action) {
    case "agent.chat": {
      const tools = arr(m, "tools").length;
      return {
        agent: "Agente IA",
        module: "Cerebro",
        text: tools > 0 ? `Respondió una consulta usando ${tools} herramienta${tools === 1 ? "" : "s"}` : "Respondió una consulta",
        status: "auto",
      };
    }
    case "approval.decided": {
      const decision = str(m, "decision");
      const outcome = str(m, "outcome");
      const type = str(m, "actionType") ?? "acción";
      const label =
        type === "budget_update"
          ? "cambio de presupuesto"
          : type === "campaign_launch"
            ? "lanzamiento de campaña"
            : type === "creative_approval"
              ? "creativo"
              : type === "support_escalation"
                ? "caso de soporte"
              : type;
      if (outcome === "failed") return { agent: "Approval Agent", module: "Cerebro", text: `Falló al ejecutar ${label} aprobado`, status: "error" };
      if (decision === "rejected") return { agent: "Approval Agent", module: "Cerebro", text: `Rechazado: ${label}`, status: "rechazado" };
      return {
        agent: "Approval Agent",
        module: "Cerebro",
        text: outcome === "completed" ? `Aprobado y aplicado: ${label}` : `Aprobado: ${label}`,
        status: "aprobado",
      };
    }
    case "risk.spend_cap_updated": {
      const cap = num(m, "cap");
      return {
        agent: "Spend Guard",
        module: "Inteligencia",
        text: cap !== null ? `Fijó el límite diario de pauta en ${cap.toFixed(2)}` : "Quitó el límite diario de pauta",
        status: who,
      };
    }
    case "support.received": {
      const human = m.needsHuman === true;
      const intents: Record<string, string> = {
        where_is_my_order: "dónde está su pedido",
        refund: "un reembolso",
        return: "una devolución o cambio",
        cancel: "cancelar",
        address_change: "cambiar la dirección",
        complaint: "una queja",
        product_question: "una pregunta de producto",
      };
      const what = intents[str(m, "intent") ?? ""] ?? "un mensaje";
      return {
        agent: "Customer Service Agent",
        module: "Atención al cliente",
        text: human ? `Un cliente pide ${what}: borrador listo, lo decide una persona` : `Un cliente pregunta por ${what}: borrador listo para revisar`,
        status: human ? "persona" : "auto",
      };
    }
    case "ad_spend.imported": {
      const days = num(m, "days");
      const ch: Record<string, string> = { tiktok: "TikTok", google: "Google Ads", otro: "otro canal" };
      return { agent: "Media Buyer Agent", module: "Marketing", text: `Cargó ${days ?? "varios"} ${days === 1 ? "día" : "días"} de pauta de ${ch[str(m, "channel") ?? ""] ?? "otro canal"}`, status: who };
    }
    case "reviews.imported": {
      const n = num(m, "count");
      return { agent: "Voice of Customer Agent", module: "Marketing", text: `Importó ${n ?? "varias"} ${n === 1 ? "reseña" : "reseñas"}`, status: who };
    }
    case "voice.analyzed":
      return { agent: "Voice of Customer Agent", module: "Marketing", text: "Analizó lo que dicen los clientes y propuso hooks", status: who };
    case "whatsapp.connected":
      return { agent: "Customer Service Agent", module: "Integraciones", text: "Conectó el número de WhatsApp Business", status: who };
    case "support.sent":
      return { agent: "Customer Service Agent", module: "Atención al cliente", text: "Se envió una respuesta a un cliente", status: who };
    case "anomaly.detected": {
      const type = str(m, "type") ?? "";
      const spend = type === "spend_spike" || type === "spend_no_sales" || type === "over_cap";
      return {
        agent: spend ? "Spend Guard" : "Anomaly Agent",
        module: "Inteligencia",
        text: str(m, "message") ?? "Detectó algo fuera de lo normal",
        status: str(m, "severity") === "info" ? "auto" : "error",
      };
    }
    case "shopify.access_denied": {
      const names: Record<string, string> = { customers: "clientes", orders: "órdenes", products: "productos" };
      const list = arr(m, "resources")
        .map((r) => (typeof r === "string" ? (names[r] ?? r) : null))
        .filter((r): r is string => !!r);
      return {
        agent: "Store Agent",
        module: "Integraciones",
        text: `Shopify no da acceso a ${list.length ? list.join(", ") : "parte de los datos"}: falta aprobar el acceso a datos de clientes en la app`,
        status: "error",
      };
    }
    case "nightly.completed": {
      const ok = m.storeOk === true && m.jobFailed === false;
      return {
        agent: "Task Manager Agent",
        module: "Cerebro",
        text: ok ? "Corrió el trabajo nocturno sin fallas" : "El trabajo nocturno terminó con fallas",
        status: ok ? "auto" : "error",
      };
    }
    case "creative.submitted":
      return { agent: "Creative Strategist", module: "Marketing", text: "Envió una idea creativa a aprobación", status: who };
    case "meta_sync_completed": {
      const errors = arr(m, "errors").length;
      const created = num(m, "campaignsCreated") ?? 0;
      const updated = num(m, "campaignsUpdated") ?? 0;
      return {
        agent: "Meta Ads Agent",
        module: "Marketing",
        text:
          errors > 0
            ? `Sincronizó Meta con ${errors} error${errors === 1 ? "" : "es"}`
            : `Sincronizó Meta: ${created} campañas nuevas, ${updated} actualizadas`,
        status: errors > 0 ? "error" : "auto",
      };
    }
    case "meta_spend_rollup_completed":
      return { agent: "Attribution Agent", module: "Inteligencia", text: "Consolidó el gasto diario de Meta", status: "auto" };
    case "order_attribution_run":
      return { agent: "Attribution Agent", module: "Inteligencia", text: "Atribuyó órdenes a campañas", status: who };
    case "meta_campaign_created":
      return { agent: "Meta Ads Agent", module: "Marketing", text: "Creó una campaña en Meta", status: who };
    case "meta_campaign_duplicated":
      return { agent: "Meta Ads Agent", module: "Marketing", text: "Duplicó una campaña", status: who };
    case "meta_campaign_activated":
      return { agent: "Meta Ads Agent", module: "Marketing", text: "Activó una campaña", status: who };
    case "meta_campaign_paused":
      return { agent: "Meta Ads Agent", module: "Marketing", text: "Pausó una campaña", status: who };
    case "meta_campaign_deleted":
      return { agent: "Meta Ads Agent", module: "Marketing", text: "Eliminó una campaña", status: who };
    case "meta_campaign_budget_updated": {
      const cents = num(m, "dailyBudgetCents");
      return {
        agent: "Meta Ads Agent",
        module: "Marketing",
        text: cents !== null ? `Cambió el presupuesto diario a ${(cents / 100).toFixed(2)}` : "Cambió un presupuesto",
        status: who,
      };
    }
    case "meta_adset_created":
      return { agent: "Meta Ads Agent", module: "Marketing", text: "Creó un conjunto de anuncios", status: who };
    case "supplier_order_created": {
      const items = num(m, "items");
      return {
        agent: "Fulfillment Agent",
        module: "Operaciones",
        text: items !== null ? `Envió una orden a CJ (${items} producto${items === 1 ? "" : "s"})` : "Envió una orden a CJ",
        status: who,
      };
    }
    case "supplier_link_created":
      return { agent: "Supplier Finder", module: "Operaciones", text: "Vinculó un variante con su proveedor en CJ", status: who };
    case "variant_cost_updated": {
      const count = num(m, "count");
      return {
        agent: "P&L Agent",
        module: "Producto",
        text: count && count > 1 ? `Actualizó el costo de ${count} variantes` : "Actualizó el costo de un variante",
        status: who,
      };
    }
    case "product_deleted": {
      const title = str(m, "title");
      return { agent: "Store Agent", module: "Producto", text: title ? `Eliminó el producto “${title}”` : "Eliminó un producto", status: who };
    }
    case "store.connected":
      return { agent: "Store Agent", module: "Integraciones", text: "Conectó la tienda de Shopify", status: who };
    case "meta_account_connected":
      return { agent: "Meta Ads Agent", module: "Integraciones", text: "Conectó la cuenta de Meta", status: who };
    case "meta_account_disconnected":
      return { agent: "Meta Ads Agent", module: "Integraciones", text: "Desconectó la cuenta de Meta", status: who };
    case "supplier_connected":
      return { agent: "Supplier Finder", module: "Integraciones", text: "Conectó el proveedor CJ", status: who };
    case "invitation.created":
      return { agent: "Equipo", module: "Equipo", text: "Invitó a un miembro al equipo", status: who };
    case "invitation.accepted":
      return { agent: "Equipo", module: "Equipo", text: "Un miembro aceptó la invitación", status: who };
    case "workspace.created":
      return { agent: "Equipo", module: "Equipo", text: "Creó el espacio de trabajo", status: who };
    default:
      return { agent: "Sistema", module: "Cerebro", text: row.action.replace(/[._]/g, " "), status: who };
  }
}
