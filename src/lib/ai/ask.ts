// Única llamada de "un prompt, un texto" a Claude (el chat del agente tiene su propio bucle).
//
// claude-sonnet-5 piensa por defecto: la respuesta empieza con un bloque de pensamiento, así que leer
// content[0] fallaba, y ese pensamiento gasta max_tokens. Para estas tareas cortas se apaga y el
// texto se busca por tipo. Probado en tests/ask-claude.test.ts.

export const CLAUDE_MODEL = "claude-sonnet-5";

type ClaudeResponse = { content?: { type: string; text?: string }[]; stop_reason?: string; error?: { message?: string } };

export async function askClaude(input: {
  apiKey: string;
  prompt: string;
  maxTokens: number;
  model?: string;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const res = await (input.fetchImpl ?? fetch)("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": input.apiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: input.model ?? CLAUDE_MODEL,
      max_tokens: input.maxTokens,
      thinking: { type: "disabled" },
      messages: [{ role: "user", content: input.prompt }],
    }),
  });
  const data = (await res.json().catch(() => ({}))) as ClaudeResponse;
  if (!res.ok) throw new Error(`Claude ${res.status}: ${data.error?.message ?? "sin detalle"}`);
  // Un JSON o un borrador cortado a la mitad no sirve: mejor un error claro que guardarlo.
  if (data.stop_reason === "max_tokens") throw new Error("La respuesta de Claude llegó cortada (max_tokens)");
  const text = (data.content ?? []).flatMap((c) => (c.type === "text" && c.text ? [c.text] : [])).join("").trim();
  if (!text) throw new Error("Claude no devolvió texto");
  return text;
}

/**
 * Lee el JSON de una respuesta de Claude. A veces lo envuelve en ```json o escribe una frase antes o
 * después aunque se le pida que no: se toma desde el primer corchete o llave hasta su cierre.
 */
export function readJson(text: string, kind: "array" | "object"): unknown {
  const [open, close] = kind === "array" ? ["[", "]"] : ["{", "}"];
  const end = text.lastIndexOf(close);
  // La frase previa puede traer un corchete suelto: se prueba cada apertura hasta que una sirva.
  for (let start = text.indexOf(open); start >= 0 && start < end; start = text.indexOf(open, start + 1)) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      // sigue con la próxima apertura
    }
  }
  throw new Error(`Claude no devolvió un JSON válido: ${text.slice(0, 300)}`);
}

type WebBlock = { type: string; text?: string; content?: unknown };
type WebResponse = { content?: WebBlock[]; stop_reason?: string; error?: { message?: string } };

const MAX_WEB_TURNS = 3;

/**
 * Como askClaude, pero Claude puede buscar en la web. Devuelve también las direcciones que la búsqueda
 * trajo de verdad: quien llama descarta cualquier enlace que no esté ahí, porque el modelo puede
 * escribir uno que no existe.
 */
export async function askClaudeWeb(input: {
  apiKey: string;
  prompt: string;
  maxTokens: number;
  maxSearches: number;
  fetchImpl?: typeof fetch;
}): Promise<{ text: string; sources: Set<string> }> {
  const messages: { role: "user" | "assistant"; content: unknown }[] = [{ role: "user", content: input.prompt }];
  const blocks: WebBlock[] = [];
  for (let turn = 0; turn < MAX_WEB_TURNS; turn++) {
    const res = await (input.fetchImpl ?? fetch)("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": input.apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: input.maxTokens,
        thinking: { type: "disabled" },
        tools: [{ type: "web_search_20250305", name: "web_search", max_uses: input.maxSearches }],
        messages,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as WebResponse;
    if (!res.ok) throw new Error(`Claude ${res.status}: ${data.error?.message ?? "sin detalle"}`);
    if (data.stop_reason === "max_tokens") throw new Error("La respuesta de Claude llegó cortada (max_tokens)");
    blocks.push(...(data.content ?? []));
    if (data.stop_reason !== "pause_turn") {
      const text = blocks.flatMap((b) => (b.type === "text" && b.text ? [b.text] : [])).join("").trim();
      if (!text) throw new Error("Claude no devolvió texto");
      // Un error de búsqueda llega como objeto en `content`, no como lista.
      const found = blocks.flatMap((b) => (b.type === "web_search_tool_result" && Array.isArray(b.content) ? (b.content as { url?: unknown }[]) : []));
      return { text, sources: new Set(found.flatMap((r) => (typeof r.url === "string" ? [r.url] : []))) };
    }
    // Turno en pausa: se devuelve tal cual, en un solo mensaje, para que siga donde quedó.
    messages.splice(1, messages.length, { role: "assistant", content: blocks });
  }
  throw new Error("La búsqueda web de Claude no terminó");
}
