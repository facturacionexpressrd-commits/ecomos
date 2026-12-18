// Clasificación por reglas (sin IA) de un mensaje de cliente. Decide QUÉ quiere el cliente y si el
// caso toca dinero o algo que el agente no debe decidir solo: esos casos siempre van a una persona.
// Funciones puras, probadas en tests/support.test.ts.

export type SupportIntent =
  | "where_is_my_order"
  | "refund"
  | "return"
  | "cancel"
  | "address_change"
  | "complaint"
  | "product_question"
  | "other";

// El orden importa: lo que toca dinero se evalúa antes que "¿dónde está mi pedido?".
const RULES: { intent: SupportIntent; words: RegExp }[] = [
  { intent: "refund", words: /\b(reembols\w*|devu[eé]lv\w*\s+(mi|el)\s+dinero|refund\w*|money back|chargeback|contracargo)\b/i },
  { intent: "cancel", words: /\b(cancel\w*|anul\w*)\b/i },
  { intent: "return", words: /\b(devoluci[oó]n|devolver|cambiar\s+(el|la|mi)|cambio de talla|return\w*|exchange)\b/i },
  { intent: "address_change", words: /\b(cambiar\s+(la\s+)?direcci[oó]n|direcci[oó]n\s+(equivocada|incorrecta|nueva)|change\s+(my\s+)?address|wrong address)\b/i },
  {
    intent: "complaint",
    words: /\b(estafa|fraude|queja|reclamo|lleg[oó]\s+(roto|rota|da[ñn]ad\w*|incomplet\w*)|defectuos\w*|da[ñn]ad\w*|scam|broken|damaged|terrible|p[eé]simo|abogado|denuncia\w*)\b/i,
  },
  {
    intent: "where_is_my_order",
    words: /\b(d[oó]nde\s+est[aá]|no\s+(me\s+)?ha\s+llegado|no\s+ha\s+llegado|cu[aá]ndo\s+llega|rastreo|tracking|seguimiento|env[ií]o|where\s+is\s+my|hasn'?t\s+arrived|shipping|status\s+of\s+my\s+order|estado\s+de\s+mi\s+pedido)\b/i,
  },
  { intent: "product_question", words: /\b(talla|tallas|medida|material|color|disponible|stock|size|sizes|available|precio|price)\b/i },
];

/** Intenciones que mueven dinero o compromisos: el agente redacta, pero decide una persona. */
export const HUMAN_INTENTS: ReadonlySet<SupportIntent> = new Set(["refund", "return", "cancel", "address_change", "complaint"]);

export function classifyIntent(text: string): SupportIntent {
  for (const rule of RULES) if (rule.words.test(text)) return rule.intent;
  return "other";
}

export function needsHuman(intent: SupportIntent): boolean {
  return HUMAN_INTENTS.has(intent);
}

/**
 * Número de pedido que el cliente menciona: "#1042", "pedido 1042", "orden #1042", "order 1042".
 * Devuelve el nombre como lo guarda Shopify ("#1042"), o null.
 */
export function extractOrderNumber(text: string): string | null {
  const m =
    text.match(/#\s?(\d{3,8})\b/) ??
    text.match(/\b(?:pedido|orden|order|compra)\s*(?:n[uú]mero|no\.?|num\.?|number)?\s*:?\s*#?\s?(\d{3,8})\b/i);
  return m ? `#${m[1]}` : null;
}

/** Asunto sin "Re:", "RE:", "Fwd:", para agrupar respuestas en la misma conversación. */
export function baseSubject(subject: string): string {
  return subject.replace(/^\s*((re|fw|fwd|rv)\s*:\s*)+/i, "").trim().toLowerCase();
}

/**
 * Quita del cuerpo lo citado de correos anteriores ("El lun, ... escribió:", líneas con ">"), para
 * que el borrador responda solo a lo nuevo.
 */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    if (/^\s*(El|On)\s.+(escribi[oó]|wrote):\s*$/i.test(line)) break;
    if (/^-{2,}\s*(Original Message|Mensaje original)/i.test(line)) break;
    if (/^\s*>/.test(line)) continue;
    out.push(line);
  }
  return out.join("\n").trim();
}

/** Dirección de entrada de una tienda: soporte-<storeId>@<dominio de recepción>. */
export function inboundAddress(storeId: string, domain: string): string {
  return `soporte-${storeId}@${domain}`;
}

/** storeId a partir de cualquier destinatario "soporte-<storeId>@…"; null si ninguno coincide. */
export function storeIdFromRecipients(recipients: string[]): string | null {
  for (const raw of recipients) {
    const addr = (raw.match(/<([^>]+)>/)?.[1] ?? raw).trim().toLowerCase();
    const m = addr.match(/^soporte-([a-z0-9]{10,40})@/);
    if (m) return m[1];
  }
  return null;
}
