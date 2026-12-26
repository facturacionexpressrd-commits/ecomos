import { describe, expect, it } from "vitest";
import { buildPositioningPrompt, parsePositioning, readSaved } from "@/lib/positioning/positioning";

const input = {
  title: "30 Deep Crewneck",
  description: "Heavyweight fleece with a bold back print.",
  price: "60",
  variants: ["Black / M"],
  reviews: ["Fits great, I wear it every week"],
  competitorAngles: ["precio"],
};
const answer = (over: Record<string, unknown> = {}) =>
  "Aquí va:\n" +
  JSON.stringify({
    audience: "People who collect small-batch streetwear.",
    difference: "A bold back print on heavyweight fleece.",
    message: "Wear the 30 Deep name loud.",
    proof: ["heavyweight fleece", "Made in Italy"],
    missing: ["Fabric weight"],
    ...over,
  });

describe("parsePositioning", () => {
  it("conserva solo las pruebas que existen en el material", () => {
    expect(parsePositioning(answer(), input)?.proof).toEqual(["heavyweight fleece"]);
  });

  it("rechaza números que no están en el material", () => {
    expect(parsePositioning(answer({ audience: "Men aged 18-34." }), input)).toBeNull();
    expect(parsePositioning(answer({ message: "Only $60." }), input)).not.toBeNull();
  });

  it("rechaza respuestas incompletas o sin JSON", () => {
    expect(parsePositioning(answer({ message: "" }), input)).toBeNull();
    expect(parsePositioning("no puedo", input)).toBeNull();
  });
});

describe("buildPositioningPrompt", () => {
  it("dice cuando no hay ficha ni reseñas, en vez de dejar el hueco", () => {
    const p = buildPositioningPrompt({ ...input, description: "", reviews: [] }, "English");
    expect(p).toContain("la ficha no tiene descripción");
    expect(p).toContain("sin reseñas");
    expect(p).toContain("Escribe en English");
  });
});

describe("readSaved", () => {
  it("ignora un intento que no terminó", () => {
    expect(readSaved({ productId: "p1", productTitle: "x" })).toBeNull();
    const result = parsePositioning(answer(), input);
    expect(readSaved({ productId: "p1", result })).toEqual({ productId: "p1", result });
  });
});
