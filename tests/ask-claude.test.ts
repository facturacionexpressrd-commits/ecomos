import { describe, expect, it, vi } from "vitest";
import { askClaude } from "@/lib/ai/ask";

const reply = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
const ask = (fetchImpl: ReturnType<typeof reply>) => askClaude({ apiKey: "k", prompt: "hola", maxTokens: 100, fetchImpl });

describe("askClaude", () => {
  it("lee el texto aunque la respuesta empiece con un bloque de pensamiento", async () => {
    expect(await ask(reply({ content: [{ type: "thinking", thinking: "" }, { type: "text", text: "[1]" }] }))).toBe("[1]");
  });
  it("apaga el pensamiento para no gastar el límite de tokens", async () => {
    const f = reply({ content: [{ type: "text", text: "ok" }] });
    await ask(f);
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toMatchObject({ model: "claude-sonnet-5", max_tokens: 100, thinking: { type: "disabled" } });
  });
  it("una respuesta cortada, vacía o con error falla con un mensaje claro", async () => {
    await expect(ask(reply({ stop_reason: "max_tokens", content: [{ type: "text", text: "[{" }] }))).rejects.toThrow("cortada");
    await expect(ask(reply({ content: [{ type: "thinking" }] }))).rejects.toThrow("no devolvió texto");
    await expect(ask(reply({ error: { message: "overloaded" } }, 529))).rejects.toThrow("529: overloaded");
  });
});
