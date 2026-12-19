import { createHmac, timingSafeEqual } from "node:crypto";

// WhatsApp Business Cloud API (Meta). Lo puro (firma, lectura del webhook, ventana de 24 h) se
// prueba en tests/whatsapp.test.ts; el envío y la verificación del número llaman a la Graph API.
//
// Regla de Meta: una respuesta libre solo se puede enviar dentro de las 24 h siguientes al último
// mensaje del cliente. Pasado ese plazo hace falta una plantilla aprobada, que EcomOS aún no envía.

export const GRAPH = "https://graph.facebook.com/v21.0";
export const WINDOW_MS = 24 * 60 * 60 * 1000;

/** Firma X-Hub-Signature-256 ("sha256=<hex>") con el App Secret de la app de Meta. */
export function verifyMetaSignature(appSecret: string, body: string, header: string | null): boolean {
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const given = Buffer.from(header.slice(7), "hex");
  const expected = createHmac("sha256", appSecret).update(body).digest();
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export type WhatsAppInbound = { phoneNumberId: string; from: string; name: string | null; messageId: string; text: string; timestamp: Date };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/**
 * Mensajes de clientes en un webhook de WhatsApp. Ignora estados (entregado/leído) y lo que no
 * es texto se registra con una descripción ("[imagen]") para que una persona lo vea.
 */
export function parseWhatsAppWebhook(payload: unknown): WhatsAppInbound[] {
  const out: WhatsAppInbound[] = [];
  for (const entry of arr(obj(payload).entry)) {
    for (const change of arr(obj(entry).changes)) {
      const value = obj(obj(change).value);
      const phoneNumberId = String(obj(value.metadata).phone_number_id ?? "");
      if (!phoneNumberId) continue;
      const names = new Map(arr(value.contacts).map((c) => [String(obj(c).wa_id ?? ""), String(obj(obj(c).profile).name ?? "") || null]));
      for (const m of arr(value.messages)) {
        const msg = obj(m);
        const from = String(msg.from ?? "");
        const id = String(msg.id ?? "");
        if (!from || !id) continue;
        const type = String(msg.type ?? "");
        const text =
          type === "text"
            ? String(obj(msg.text).body ?? "")
            : type === "button"
              ? String(obj(msg.button).text ?? "")
              : type === "interactive"
                ? String(obj(obj(msg.interactive).button_reply).title ?? obj(obj(msg.interactive).list_reply).title ?? "")
                : ({ image: "[imagen]", audio: "[nota de voz]", video: "[video]", document: "[documento]", sticker: "[sticker]", location: "[ubicación]" } as Record<string, string>)[type] ?? `[${type || "mensaje"}]`;
        const caption = obj(msg[type]).caption;
        const ts = Number(msg.timestamp);
        out.push({
          phoneNumberId,
          from,
          name: names.get(from) ?? null,
          messageId: id,
          text: typeof caption === "string" && caption ? `${text} ${caption}` : text,
          timestamp: Number.isFinite(ts) ? new Date(ts * 1000) : new Date(),
        });
      }
    }
  }
  return out;
}

/** ¿Se puede responder con texto libre? Solo si el último mensaje del cliente tiene menos de 24 h. */
export function withinWindow(lastInbound: Date | null, now: Date = new Date()): boolean {
  return !!lastInbound && now.getTime() - lastInbound.getTime() < WINDOW_MS;
}

/** "+1 (809) 555-1234" → "18095551234" (como Meta identifica a los clientes). */
export function normalizePhone(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 8 ? digits : null;
}

export async function sendWhatsAppText(phoneNumberId: string, token: string, to: string, body: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`${GRAPH}/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { preview_url: false, body } }),
  });
  if (res.ok) return { ok: true };
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } };
  return { ok: false, error: data.error?.message ?? `HTTP ${res.status}` };
}

/** Comprueba que el token ve el número; devuelve su teléfono y nombre verificado. */
export async function fetchPhoneInfo(phoneNumberId: string, token: string): Promise<{ displayPhone: string | null; verifiedName: string | null } | { error: string }> {
  const res = await fetch(`${GRAPH}/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name`, { headers: { Authorization: `Bearer ${token}` } });
  const data = (await res.json().catch(() => ({}))) as { display_phone_number?: string; verified_name?: string; error?: { message?: string } };
  if (!res.ok) return { error: data.error?.message ?? `HTTP ${res.status}` };
  return { displayPhone: data.display_phone_number ?? null, verifiedName: data.verified_name ?? null };
}
