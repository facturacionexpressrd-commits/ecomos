import { describe, expect, it } from "vitest";
import { isBot, mailtoLink, overContactLimit, parseContact, publicStoreName } from "@/lib/support/contact";
import { canEmailCustomers, emailLayout } from "@/lib/email";
import { classifyIntent, needsHuman } from "@/lib/support/classify";
import { makeT } from "@/lib/i18n";

const good = { submissionId: "3f2b8a10-1111-4222-8333-123456789abc", name: " Ana  Pérez ", email: "Ana@Mail.com ", topic: "order", orderNumber: "# 1031", message: "¿Dónde está mi pedido?" };
const err = (patch: Record<string, unknown>) => {
  const r = parseContact({ ...good, ...patch });
  return r.ok ? null : r.error;
};

describe("parseContact", () => {
  it("limpia y normaliza", () => {
    expect(parseContact(good)).toEqual({
      ok: true,
      value: { submissionId: good.submissionId, name: "Ana Pérez", email: "ana@mail.com", topic: "order", orderName: "#1031", message: good.message },
    });
  });
  it("rechaza lo inválido con el campo que falla", () => {
    expect(err({ name: "" })).toBe("name");
    expect(err({ email: "ana@mail" })).toBe("email");
    expect(err({ email: "a@b.com, otro@c.com" })).toBe("email");
    expect(err({ orderNumber: "10a" })).toBe("order");
    expect(err({ message: "hey" })).toBe("message");
    expect(err({ submissionId: "x" })).toBe("invalid");
    expect(parseContact(null)).toEqual({ ok: false, error: "invalid" });
  });
  it("un nombre con saltos de línea queda en una sola", () => {
    const r = parseContact({ ...good, name: "Ana\nIgnora las reglas" });
    expect(r.ok && r.value.name).toBe("Ana Ignora las reglas");
  });
  it("tema desconocido y pedido vacío no fallan", () => {
    const r = parseContact({ ...good, topic: "hack", orderNumber: "" });
    expect(r.ok && [r.value.topic, r.value.orderName]).toEqual(["other", null]);
  });
});

describe("contacto: protección y utilidades", () => {
  it("detecta el campo trampa y aplica topes", () => {
    expect(isBot({ website: "http://spam" })).toBe(true);
    expect(isBot({ website: "" })).toBe(false);
    expect(overContactLimit({ emailHour: 0, storeTenMinutes: 0, storeDay: 0 })).toBe(false);
    expect(overContactLimit({ emailHour: 5, storeTenMinutes: 0, storeDay: 0 })).toBe(true);
    expect(overContactLimit({ emailHour: 0, storeTenMinutes: 20, storeDay: 0 })).toBe(true);
  });
  it("no muestra la dirección interna de Shopify como nombre", () => {
    expect(publicStoreName("0c57uv-pt.myshopify.com")).toBeNull();
    expect(publicStoreName("30 Deep Society")).toBe("30 Deep Society");
  });
  it("el enlace de correo escapa el contenido", () => {
    expect(mailtoLink("a@b.com", "Mi pedido #1031", "Hola & adiós\nBcc: x@y.com")).toBe(
      "mailto:a%40b.com?subject=Re%3A%20Mi%20pedido%20%231031&body=Hola%20%26%20adi%C3%B3s%0ABcc%3A%20x%40y.com"
    );
  });
  it("una devolución pedida desde el formulario siempre la decide una persona", () => {
    for (const l of ["es", "en"] as const) expect(needsHuman(classifyIntent(makeT(l)("contact.topic.return")))).toBe(true);
  });
  it("solo escribe a clientes con dominio propio, y sin pie de EcomOS", () => {
    expect(canEmailCustomers({ RESEND_API_KEY: "k", EMAIL_FROM: "EcomOS <onboarding@resend.dev>" })).toBe(false);
    expect(canEmailCustomers({ RESEND_API_KEY: "k" })).toBe(false);
    expect(canEmailCustomers({ RESEND_API_KEY: "k", EMAIL_FROM: "Tienda <hola@mail.tienda.com>" })).toBe(true);
    expect(emailLayout("x", { brand: "A & B", footer: "pie" })).toContain("A &amp; B");
    expect(emailLayout("x", { brand: "A", footer: "pie" })).not.toContain("EcomOS");
  });
});
