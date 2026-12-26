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
