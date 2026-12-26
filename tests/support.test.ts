import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import {
  baseSubject,
  classifyIntent,
  extractOrderNumber,
  inboundAddress,
  needsHuman,
  storeIdFromRecipients,
  stripQuoted,
} from "@/lib/support/classify";
import { verifyWebhookSignature } from "@/lib/support/signature";
import { factsForPrompt } from "@/lib/support/facts";
import { buildPrompt, fallbackDraft } from "@/lib/support/draft";

describe("classifyIntent", () => {
  it("detecta dónde está mi pedido", () => {
    expect(classifyIntent("Hola, ¿dónde está mi pedido? No me ha llegado")).toBe("where_is_my_order");
    expect(classifyIntent("Where is my order?")).toBe("where_is_my_order");
  });
  it("pone el dinero por delante del envío", () => {
    expect(classifyIntent("No ha llegado y quiero un reembolso")).toBe("refund");
    expect(classifyIntent("Quiero cancelar el pedido, no ha llegado")).toBe("cancel");
  });
  it("detecta devoluciones, quejas y preguntas", () => {
    expect(classifyIntent("Quiero hacer una devolución")).toBe("return");
    expect(classifyIntent("El producto llegó roto")).toBe("complaint");
    expect(classifyIntent("¿Tienen la talla M?")).toBe("product_question");
    expect(classifyIntent("Hola")).toBe("other");
  });
  it("manda a una persona lo que toca dinero o quejas", () => {
    expect(needsHuman("refund")).toBe(true);
    expect(needsHuman("complaint")).toBe(true);
    expect(needsHuman("where_is_my_order")).toBe(false);
  });
});

describe("extractOrderNumber", () => {
  it("lee los formatos habituales", () => {
    expect(extractOrderNumber("mi pedido #1042")).toBe("#1042");
    expect(extractOrderNumber("Pedido número 1042")).toBe("#1042");
    expect(extractOrderNumber("order 55021 please")).toBe("#55021");
    expect(extractOrderNumber("llámame al 809")).toBeNull();
  });
});

describe("hilos y direcciones", () => {
  it("agrupa respuestas por asunto base", () => {
    expect(baseSubject("Re: RE: Fwd: Mi pedido")).toBe("mi pedido");
  });
  it("quita lo citado", () => {
    expect(stripQuoted("Gracias!\n\nEl lun, 1 dic 2026 a las 9:00, Tienda escribió:\n> hola")).toBe("Gracias!");
    expect(stripQuoted("a\n> citado\nb")).toBe("a\nb");
  });
  it("resuelve la tienda por el destinatario", () => {
    const addr = inboundAddress("cmabc123def456", "x.resend.app");
    expect(storeIdFromRecipients(["otro@x.com", `Soporte <${addr}>`])).toBe("cmabc123def456");
    expect(storeIdFromRecipients(["soporte@x.resend.app"])).toBeNull();
  });
});

describe("verifyWebhookSignature", () => {
  const key = Buffer.from("secreto-de-prueba-123456");
  const secret = `whsec_${key.toString("base64")}`;
  const sign = (id: string, ts: string, body: string) => createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64");
  const now = 1_800_000_000;

  it("acepta una firma válida", () => {
    const body = '{"type":"email.received"}';
    const sig = `v1,${sign("msg_1", String(now), body)}`;
    expect(verifyWebhookSignature({ secret, id: "msg_1", timestamp: String(now), signature: `v1,xxx ${sig}`, body, nowSeconds: now })).toBe(true);
  });
  it("rechaza cuerpo alterado, firma vieja o encabezados faltantes", () => {
    const sig = `v1,${sign("msg_1", String(now), "a")}`;
    expect(verifyWebhookSignature({ secret, id: "msg_1", timestamp: String(now), signature: sig, body: "b", nowSeconds: now })).toBe(false);
    expect(verifyWebhookSignature({ secret, id: "msg_1", timestamp: String(now), signature: sig, body: "a", nowSeconds: now + 600 })).toBe(false);
    expect(verifyWebhookSignature({ secret, id: null, timestamp: String(now), signature: sig, body: "a", nowSeconds: now })).toBe(false);
  });
});

describe("hechos y borrador", () => {
  const facts = {
    orderId: "o1",
    orderName: "#1042",
    placedAt: "2026-12-10",
    financialStatus: "paid",
    verified: true,
    shipments: [{ supplierStatus: "shipped", fulfillmentStatus: "shipped", carrier: "USPS", trackingNumber: "9400" }],
  };
  it("incluye el rastreo solo si la identidad cuadra", () => {
    expect(factsForPrompt({ kind: "found", facts })).toContain("USPS 9400");
    const other = factsForPrompt({ kind: "found", facts: { ...facts, verified: false } });
    expect(other).not.toContain("9400");
    expect(other).toContain("no coincide");
  });
  it("el prompt prohíbe prometer dinero y marca casos humanos", () => {
    const p = buildPrompt({ storeName: "30 Deep", customerName: "Ana", intent: "refund", needsHuman: true, message: "quiero mi dinero", facts: "x" });
    expect(p).toContain("Nunca prometas reembolsos");
    expect(p).toContain("lo decide una persona");
  });
  it("firma en el idioma del cliente, con o sin nombre de tienda", () => {
    const p = (storeName: string | null) => buildPrompt({ storeName, customerName: null, intent: "other", needsHuman: false, message: "hi", facts: "x" });
    expect(p("30 Deep")).toContain('"The 30 Deep team" en inglés');
    expect(p(null)).toContain('"Customer support team" en inglés');
    expect(p(null)).not.toContain("null");
    expect(fallbackDraft(null, null, false)).toMatch(/Equipo de atención al cliente$/);
  });
  it("el respaldo saluda por el nombre y firma la tienda", () => {
    expect(fallbackDraft("30 Deep", "Ana Pérez", false)).toMatch(/^Hola Ana,[\s\S]*Equipo de 30 Deep$/);
  });
});
