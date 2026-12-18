import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { normalizePhone, parseWhatsAppWebhook, verifyMetaSignature, withinWindow } from "@/lib/support/whatsapp";
import { buildPrompt } from "@/lib/support/draft";

const payload = {
  object: "whatsapp_business_account",
  entry: [
    {
      changes: [
        {
          field: "messages",
          value: {
            metadata: { phone_number_id: "1234567890" },
            contacts: [{ wa_id: "18095551234", profile: { name: "Ana" } }],
            messages: [
              { from: "18095551234", id: "wamid.A", timestamp: "1800000000", type: "text", text: { body: "¿Dónde está mi pedido #1042?" } },
              { from: "18095551234", id: "wamid.B", timestamp: "1800000060", type: "image", image: { caption: "llegó así" } },
            ],
          },
        },
        { field: "messages", value: { metadata: { phone_number_id: "1234567890" }, statuses: [{ id: "wamid.X", status: "read" }] } },
      ],
    },
  ],
};

describe("webhook de WhatsApp", () => {
  it("lee texto, nombre y medios; ignora estados", () => {
    const m = parseWhatsAppWebhook(payload);
    expect(m).toHaveLength(2);
    expect(m[0]).toMatchObject({ phoneNumberId: "1234567890", from: "18095551234", name: "Ana", messageId: "wamid.A", text: "¿Dónde está mi pedido #1042?" });
    expect(m[1].text).toBe("[imagen] llegó así");
    expect(m[0].timestamp.toISOString()).toBe(new Date(1_800_000_000_000).toISOString());
  });
  it("payload raro no rompe", () => {
    expect(parseWhatsAppWebhook(null)).toEqual([]);
    expect(parseWhatsAppWebhook({ entry: [{ changes: [{ value: {} }] }] })).toEqual([]);
  });
  it("firma de Meta", () => {
    const body = JSON.stringify(payload);
    const sig = "sha256=" + createHmac("sha256", "s3cret").update(body).digest("hex");
    expect(verifyMetaSignature("s3cret", body, sig)).toBe(true);
    expect(verifyMetaSignature("s3cret", body + " ", sig)).toBe(false);
    expect(verifyMetaSignature("otro", body, sig)).toBe(false);
    expect(verifyMetaSignature("s3cret", body, null)).toBe(false);
  });
});

describe("reglas de WhatsApp", () => {
  it("ventana de 24 h", () => {
    const now = new Date("2026-12-18T12:00:00Z");
    expect(withinWindow(new Date("2026-12-17T13:00:00Z"), now)).toBe(true);
    expect(withinWindow(new Date("2026-12-17T11:59:00Z"), now)).toBe(false);
    expect(withinWindow(null, now)).toBe(false);
  });
  it("normaliza teléfonos", () => {
    expect(normalizePhone("+1 (809) 555-1234")).toBe("18095551234");
    expect(normalizePhone("123")).toBeNull();
  });
  it("el borrador de WhatsApp es corto y sin firma de correo", () => {
    const p = buildPrompt({ storeName: "30 Deep", customerName: null, intent: "other", needsHuman: false, message: "hola", facts: "x", channel: "whatsapp" });
    expect(p).toContain("mensaje de WhatsApp");
    expect(p).toContain("No firmes");
  });
});
