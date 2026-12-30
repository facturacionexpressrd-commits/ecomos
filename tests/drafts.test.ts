import { describe, expect, it } from "vitest";
import { buildDraftPrompt, draftText, parseDraft, readSavedDraft } from "@/lib/content/drafts";

const input = { store: "30 Deep Society", title: "Money Is King Crewneck", description: "Statue of Liberty back print. 2 for $100.", price: "60", variants: ["Black / M"], reviews: [], message: null };
const social = (over: Record<string, unknown> = {}) =>
  "Listo:\n" + JSON.stringify({ instagram: "Wear the statement.", tiktok: "Turn around.", facebook: "Our crewneck, $60.", hashtags: ["30deep", "#streetwear", "#streetwear", "a b"], ...over });

describe("parseDraft", () => {
  it("acepta números del material y limpia los hashtags", () => {
    const d = parseDraft("social", social(), input);
    expect(d?.kind === "social" && d.result.hashtags).toEqual(["#30deep", "#streetwear", "#ab"]);
  });

  it("rechaza un descuento o una cantidad inventada, en cualquier campo", () => {
    expect(parseDraft("social", social({ tiktok: "20% off today" }), input)).toBeNull();
    expect(parseDraft("social", social({ hashtags: ["#only5left"] }), input)).toBeNull();
    expect(parseDraft("email", JSON.stringify({ subject: "Last 5", preheader: "", body: "Hi" }), input)).toBeNull();
    expect(parseDraft("ugc", JSON.stringify({ hook: "Look", scenes: [{ shot: "Front", line: "x", onScreen: "-50%" }], cta: "" }), input)).toBeNull();
  });

  it("no confunde la numeración de escenas con un número inventado", () => {
    const scenes = Array.from({ length: 5 }, () => ({ shot: "Back print", line: "Look", onScreen: "" }));
    const d = parseDraft("ugc", JSON.stringify({ hook: "Look", scenes, cta: "Shop" }), input);
    expect(d && draftText(d)[0].text).toContain("5. Back print");
  });

  it("rechaza respuestas incompletas o sin JSON", () => {
    expect(parseDraft("email", JSON.stringify({ subject: "Hi" }), input)).toBeNull();
    expect(parseDraft("ugc", JSON.stringify({ hook: "Hi", scenes: [] }), input)).toBeNull();
    expect(parseDraft("social", "no puedo", input)).toBeNull();
  });
});

it("arma el correo con línea en blanco antes del cuerpo aunque no haya preheader", () => {
  const d = parseDraft("email", JSON.stringify({ subject: "New drop", body: "Hello [ENLACE]" }), input);
  expect(d && draftText(d)[0].text).toBe("New drop\n\nHello [ENLACE]");
});

it("lee lo guardado e ignora un intento que no terminó", () => {
  const d = parseDraft("social", social(), input)!;
  expect(readSavedDraft({ productId: "p", kind: "social", result: d.result })).toEqual({ productId: "p", draft: d });
  expect(readSavedDraft({ productId: "p", kind: "social" })).toBeNull();
  expect(readSavedDraft({ productId: "p", kind: "otro", result: d.result })).toBeNull();
});

it("el prompt pide cada forma en el idioma elegido", () => {
  expect(buildDraftPrompt("ugc", input, "English")).toContain("Escribe en English");
});
