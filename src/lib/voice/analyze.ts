import { CLAUDE_MODEL } from "@/lib/ai/providers/claude";

// Voz del cliente: Claude agrupa reseñas y mensajes de soporte en temas (elogios, quejas,
// preguntas) y propone hooks para anuncios. Regla dura: cada cita debe existir tal cual en los
// textos de origen; las que no aparecen se descartan (verifyInsight). Los conteos los da Claude y
// se muestran como aproximados.

export type VoiceTheme = { theme: string; count: number; quote: string | null };
export type VoiceHook = { hook: string; angle: string; basedOn: string };
export type VoiceInsightData = { praise: VoiceTheme[]; complaints: VoiceTheme[]; questions: VoiceTheme[]; hooks: VoiceHook[]; summary: string };

export type VoiceSource = { kind: "reseña" | "soporte"; rating: number | null; text: string };

export function buildVoicePrompt(storeName: string, sources: VoiceSource[]): string {
  const lines = sources.map((s, i) => `[${i + 1}] (${s.kind}${s.rating ? ` ${s.rating}★` : ""}) ${s.text.replace(/\s+/g, " ").slice(0, 600)}`).join("\n");
  return `Analiza lo que dicen los clientes de la tienda "${storeName}". Abajo hay ${sources.length} textos reales (reseñas y mensajes de soporte).

Devuelve SOLO un JSON válido con esta forma:
{"summary": "2 frases", "praise": [{"theme": "...", "count": N, "quote": "..."}], "complaints": [...], "questions": [...], "hooks": [{"hook": "...", "angle": "...", "basedOn": "tema del que sale"}]}

Reglas:
- Máximo 5 temas por lista y 5 hooks. "count" = cuántos textos mencionan el tema.
- "quote" debe ser un fragmento COPIADO EXACTAMENTE de un texto (máx. 20 palabras), o null. Nunca inventes ni corrijas citas.
- Los hooks son primeras frases para anuncios en la voz del cliente, basados solo en lo que dicen los textos; no prometas nada que los textos no respalden.
- Escribe en español.

Textos:
${lines}`;
}

const norm = (s: string) => s.toLowerCase().replace(/[“”"«»]/g, "").replace(/\s+/g, " ").trim();

const theme = (v: unknown): VoiceTheme | null => {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.theme !== "string" || !o.theme.trim()) return null;
  return { theme: o.theme.slice(0, 120), count: typeof o.count === "number" && o.count >= 0 ? Math.round(o.count) : 0, quote: typeof o.quote === "string" ? o.quote.slice(0, 300) : null };
};

/** Lee la respuesta de Claude (tolera texto alrededor del JSON). null si no hay JSON utilizable. */
export function parseInsight(text: string): VoiceInsightData | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  const list = (k: string) => (Array.isArray(o[k]) ? (o[k] as unknown[]).map(theme).filter((t): t is VoiceTheme => !!t).slice(0, 5) : []);
  const hooks = Array.isArray(o.hooks)
    ? (o.hooks as unknown[])
        .map((h) => (h && typeof h === "object" ? (h as Record<string, unknown>) : null))
        .filter((h): h is Record<string, unknown> => !!h && typeof h.hook === "string")
        .slice(0, 5)
        .map((h) => ({ hook: String(h.hook).slice(0, 200), angle: typeof h.angle === "string" ? h.angle.slice(0, 80) : "", basedOn: typeof h.basedOn === "string" ? h.basedOn.slice(0, 120) : "" }))
    : [];
  return { summary: typeof o.summary === "string" ? o.summary.slice(0, 400) : "", praise: list("praise"), complaints: list("complaints"), questions: list("questions"), hooks };
}

/** Quita las citas que no aparecen literalmente en ningún texto de origen; topa conteos al total. */
export function verifyInsight(data: VoiceInsightData, sources: VoiceSource[]): VoiceInsightData {
  const corpus = sources.map((s) => norm(s.text));
  const fix = (t: VoiceTheme): VoiceTheme => ({
    ...t,
    count: Math.min(t.count, sources.length),
    quote: t.quote && norm(t.quote).length >= 4 && corpus.some((c) => c.includes(norm(t.quote!))) ? t.quote : null,
  });
  return { ...data, praise: data.praise.map(fix), complaints: data.complaints.map(fix), questions: data.questions.map(fix) };
}

export async function callClaude(prompt: string): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY no configurada");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: 1800, messages: [{ role: "user", content: prompt }] }),
  });
  if (!res.ok) throw new Error(`Claude ${res.status}`);
  const data = (await res.json()) as { content?: { type: string; text?: string }[] };
  return data.content?.find((c) => c.type === "text")?.text ?? "";
}
