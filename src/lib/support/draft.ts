import { CLAUDE_MODEL } from "@/lib/ai/providers/claude";
import type { SupportIntent } from "./classify";

// Redacta la respuesta al cliente. Es un BORRADOR: una persona lo revisa y lo envía. Reglas duras:
// solo usa los hechos dados (nunca inventa fechas, rastreos ni precios) y nunca promete reembolsos,
// devoluciones, cancelaciones ni compensaciones: en esos casos dice que el equipo lo está revisando.

export function buildPrompt(input: {
  storeName: string;
  customerName: string | null;
  intent: SupportIntent;
  needsHuman: boolean;
  message: string;
  facts: string;
  channel?: "email" | "whatsapp" | "test";
}): string {
  const wa = input.channel === "whatsapp";
  return `Eres el agente de atención al cliente de la tienda "${input.storeName}". Escribe el BORRADOR de respuesta a este ${wa ? "mensaje de WhatsApp" : "correo"}.

Reglas:
- Responde en el mismo idioma del cliente. Tono cálido, breve (máximo ${wa ? "70 palabras, estilo chat, sin saludos formales" : "120 palabras"}), sin emojis.
- Usa SOLO los hechos de abajo. Si un dato no está, no lo inventes: di que lo vas a confirmar.
- Nunca prometas reembolsos, devoluciones, cambios, cancelaciones, descuentos ni compensaciones, ni fechas de entrega que no estén en los hechos.
${input.needsHuman ? "- Este caso lo decide una persona del equipo: reconoce el problema, di que el equipo lo está revisando y que responderá pronto. No resuelvas nada tú.\n" : ""}- No pidas datos de tarjeta ni contraseñas.
- ${wa ? `No firmes con "Equipo de…": es un chat. Devuelve solo el texto del mensaje.` : `Firma como "Equipo de ${input.storeName}". Devuelve solo el texto del correo, sin asunto.`}

Intención detectada: ${input.intent}
Cliente: ${input.customerName ?? "(sin nombre)"}

Hechos del pedido:
${input.facts}

Mensaje del cliente:
"""
${input.message.slice(0, 4000)}
"""`;
}

/** Respuesta de respaldo sin IA (sin ANTHROPIC_API_KEY o si Claude falla). */
export function fallbackDraft(storeName: string, customerName: string | null, needsHuman: boolean): string {
  const hello = customerName ? `Hola ${customerName.split(" ")[0]},` : "Hola,";
  const body = needsHuman
    ? "Gracias por escribirnos. Recibimos tu mensaje y una persona del equipo lo está revisando; te responderemos pronto."
    : "Gracias por escribirnos. Recibimos tu mensaje y lo estamos revisando; te responderemos pronto con la información.";
  return `${hello}\n\n${body}\n\nEquipo de ${storeName}`;
}

export async function draftReply(prompt: string): Promise<string | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: 600, messages: [{ role: "user", content: prompt }] }),
  });
  if (!res.ok) throw new Error(`Claude ${res.status}`);
  const data = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = data.content?.find((c) => c.type === "text")?.text?.trim();
  return text || null;
}
