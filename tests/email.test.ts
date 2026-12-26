import { describe, it, expect, vi, afterEach } from "vitest";
import { sendEmail, withSenderName } from "../src/lib/email";

const originalFetch = global.fetch;
const originalKey = process.env.RESEND_API_KEY;

afterEach(() => {
  global.fetch = originalFetch;
  process.env.RESEND_API_KEY = originalKey;
});

describe("withSenderName", () => {
  const from = "EcomOS <soporte@mail.example.com>";
  it("cambia el nombre y conserva la dirección", () => {
    expect(withSenderName(from, "30 Deep Society")).toBe('"30 Deep Society" <soporte@mail.example.com>');
    expect(withSenderName("soporte@mail.example.com", "Café Ñ, S.R.L.")).toBe('"Café Ñ, S.R.L." <soporte@mail.example.com>');
  });
  it("sin nombre no cambia nada", () => {
    expect(withSenderName(from)).toBe(from);
    expect(withSenderName(from, ' "<>" ')).toBe(from);
  });
  it("un nombre no puede cambiar la dirección ni añadir cabeceras", () => {
    expect(withSenderName(from, 'X" <otro@malo.com>\r\nBcc: a@b.com')).toBe('"X otro@malo.com Bcc: a@b.com" <soporte@mail.example.com>');
  });
});

describe("sendEmail", () => {
  it("manda el nombre de la tienda como remitente", async () => {
    process.env.RESEND_API_KEY = "test-key";
    const f = vi.fn().mockResolvedValue({ ok: true, text: async () => "" });
    global.fetch = f as typeof fetch;
    await sendEmail({ to: "a@example.com", subject: "hi", html: "x", fromName: "30 Deep Society" });
    expect(JSON.parse(f.mock.calls[0][1].body).from).toMatch(/^"30 Deep Society" <[^<>]+@[^<>]+>$/);
  });

  it("never throws and reports not_configured when no API key is set", async () => {
    delete process.env.RESEND_API_KEY;
    const result = await sendEmail({ to: "a@example.com", subject: "hi", html: "<p>hi</p>" });
    expect(result).toEqual({ sent: false, reason: "not_configured" });
  });

  it("reports sent:true on a 200 from Resend", async () => {
    process.env.RESEND_API_KEY = "test-key";
    global.fetch = vi.fn().mockResolvedValue({ ok: true, text: async () => "" }) as typeof fetch;
    const result = await sendEmail({ to: "a@example.com", subject: "hi", html: "<p>hi</p>" });
    expect(result).toEqual({ sent: true });
  });

  it("degrades to sent:false, never throws, on a non-2xx from Resend", async () => {
    process.env.RESEND_API_KEY = "test-key";
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 422, text: async () => "invalid from" }) as typeof fetch;
    const result = await sendEmail({ to: "a@example.com", subject: "hi", html: "<p>hi</p>" });
    expect(result).toEqual({ sent: false, reason: "http_422" });
  });

  it("degrades to sent:false, never throws, on a network failure", async () => {
    process.env.RESEND_API_KEY = "test-key";
    global.fetch = vi.fn().mockRejectedValue(new Error("ECONNREFUSED")) as typeof fetch;
    const result = await sendEmail({ to: "a@example.com", subject: "hi", html: "<p>hi</p>" });
    expect(result).toEqual({ sent: false, reason: "network_error" });
  });
});
