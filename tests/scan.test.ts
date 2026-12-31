import { describe, expect, it, vi } from "vitest";
import { askClaudeWeb } from "@/lib/ai/ask";
import { parseFindings, readSavedScan } from "@/lib/scan/scan";

const finding = (url: string) => ({ title: "Washed fleece", detail: "Growing.", idea: "Test one.", url });
const answer = (...urls: string[]) => JSON.stringify({ findings: urls.map(finding) });

describe("parseFindings", () => {
  const sources = new Set(["https://www.example.com/a/"]);
  it("solo conserva hallazgos cuya fuente salió de la búsqueda", () => {
    expect(parseFindings(answer("https://example.com/a", "https://inventado.com/x", "javascript:alert(1)"), sources)?.map((f) => f.url)).toEqual(["https://example.com/a"]);
  });
  it("distingue no encontrar nada de no poder leer la respuesta", () => {
    expect(parseFindings('{"findings": []}', sources)).toEqual([]);
    expect(parseFindings("no sé", sources)).toBeNull();
  });
});

it("readSavedScan ignora un intento que no terminó", () => {
  expect(readSavedScan({ kind: "trends" })).toBeNull();
  expect(readSavedScan({ kind: "competitor", competitorId: "c", findings: [finding("https://a.com")] })?.target).toEqual({ kind: "competitor", competitorId: "c" });
  expect(readSavedScan({ kind: "competitor", findings: [] })).toBeNull();
});

describe("askClaudeWeb", () => {
  const reply = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => body }) as Response;
  const run = (fetchImpl: typeof fetch) => askClaudeWeb({ apiKey: "k", prompt: "p", maxTokens: 10, maxSearches: 3, fetchImpl });

  it("sigue un turno en pausa y junta las fuentes de todos", async () => {
    const first = [{ type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://a.com" }] }];
    const f = vi
      .fn()
      .mockResolvedValueOnce(reply({ stop_reason: "pause_turn", content: first }))
      .mockResolvedValueOnce(reply({ stop_reason: "end_turn", content: [{ type: "web_search_tool_result", content: { type: "web_search_tool_result_error", error_code: "unavailable" } }, { type: "text", text: "ok" }] }));
    expect(await run(f)).toEqual({ text: "ok", sources: new Set(["https://a.com"]) });
    expect(JSON.parse(f.mock.calls[1][1].body).messages).toEqual([{ role: "user", content: "p" }, { role: "assistant", content: first }]);
  });

  it("falla con claridad si se corta, si la API rechaza o si nunca termina", async () => {
    await expect(run(vi.fn().mockResolvedValue(reply({ stop_reason: "max_tokens", content: [] })))).rejects.toThrow("cortada");
    await expect(run(vi.fn().mockResolvedValue(reply({ error: { message: "web search off" } }, false)))).rejects.toThrow("web search off");
    await expect(run(vi.fn().mockResolvedValue(reply({ stop_reason: "pause_turn", content: [] })))).rejects.toThrow("no terminó");
  });
});
