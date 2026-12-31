import { describe, expect, it } from "vitest";
import { buildDraftPrompt, draftText, parseDraft, readSavedDraft } from "@/lib/content/drafts";

const input = { store: "30 Deep Society", title: "Money Is King Crewneck", description: "Statue of Liberty back print. 2 for $100.", price: "60", variants: ["Black / M"], reviews: [], message: null };
const parse = (...a: Parameters<typeof parseDraft>) => {
  const r = parseDraft(...a);
  return "draft" in r ? r.draft : r.rejected;
};
const social = (over: Record<string, unknown> = {}) =>
  "Listo:\n" + JSON.stringify({ instagram: "Wear the statement.", tiktok: "Turn around.", facebook: "Our crewneck, $60.", hashtags: ["30deep", "#streetwear", "#streetwear", "a b"], ...over });

describe("parseDraft", () => {
  it("acepta números del material y limpia los hashtags", () => {
    const d = parse("social", social(), input);
    expect(typeof d !== "string" && d.kind === "social" && d.result.hashtags).toEqual(["#30deep", "#streetwear", "#ab"]);
  });

  it("rechaza un descuento o una cantidad inventada, en cualquier campo", () => {
    expect(parse("social", social({ tiktok: "20% off today" }), input)).toBe("unbacked");
    expect(parse("social", social({ hashtags: ["#only5left"] }), input)).toBe("unbacked");
    expect(parse("email", JSON.stringify({ subject: "Last 5", preheader: "", body: "Hi" }), input)).toBe("unbacked");
    expect(parse("ugc", JSON.stringify({ hook: "Look", scenes: [{ shot: "Front", line: "x", onScreen: "-50%" }], cta: "" }), input)).toBe("unbacked");
  });

  it("deja números en las indicaciones de cámara, no en lo que ve el público", () => {
    const script = (scene: Record<string, string>) => JSON.stringify({ hook: "Look", scenes: [{ shot: "Giro de 360°, 3 segundos", line: "Look", onScreen: "", ...scene }], cta: "" });
    expect(parse("ugc", script({}), input)).toHaveProperty("kind", "ugc");
    expect(parse("ugc", script({ line: "Only 7 left" }), input)).toBe("unbacked");
  });

  it("no confunde la numeración de escenas con un número inventado", () => {
    const scenes = Array.from({ length: 5 }, () => ({ shot: "Back print", line: "Look", onScreen: "" }));
    const d = parse("ugc", JSON.stringify({ hook: "Look", scenes, cta: "Shop" }), input);
    expect(typeof d !== "string" && draftText(d)[0].text).toContain("5. Back print");
  });

  it("rechaza respuestas incompletas o sin JSON", () => {
    expect(parse("email", JSON.stringify({ subject: "Hi" }), input)).toBe("incomplete");
    expect(parse("ugc", JSON.stringify({ hook: "Hi", scenes: [] }), input)).toBe("incomplete");
    expect(parse("social", "no puedo", input)).toBe("unreadable");
  });
});

it("arma el correo con línea en blanco antes del cuerpo aunque no haya preheader", () => {
  const d = parse("email", JSON.stringify({ subject: "New drop", body: "Hello [ENLACE]" }), input);
  expect(typeof d !== "string" && draftText(d)[0].text).toBe("New drop\n\nHello [ENLACE]");
});

it("lee lo guardado e ignora un intento que no terminó", () => {
  const d = parse("social", social(), input);
  if (typeof d === "string") throw new Error(d);
  expect(readSavedDraft({ productId: "p", kind: "social", result: d.result })).toEqual({ productId: "p", draft: d });
  expect(readSavedDraft({ productId: "p", kind: "social" })).toBeNull();
  expect(readSavedDraft({ productId: "p", kind: "otro", result: d.result })).toBeNull();
});

it("el prompt pide cada forma en el idioma elegido", () => {
  expect(buildDraftPrompt("ugc", input, "English")).toContain("Escribe en English");
});
