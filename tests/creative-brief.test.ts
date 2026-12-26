import { describe, expect, it } from "vitest";
import { backedIdeas, buildCreativePrompt, type CreativeBrief } from "@/lib/ai/creative-brief";
import { readJson } from "@/lib/ai/ask";
import { parseCreativeConcepts } from "@/lib/ai/providers/claude-creative";
import { productDescription } from "@/lib/shopify/description";

const brief: CreativeBrief = {
  title: "Money Is King Crewneck",
  description: "Package deal: 2 crewnecks for $100.",
  price: "60",
  audience: null,
  reviews: [{ rating: 5, body: "Super heavy, my son never takes it off!" }],
  praise: ["calidad de la tela"],
  complaints: [],
};
const idea = (text: string, hook: string) => ({
  headline: { text, hook, cta: "" },
  concepts: { image: "", video: "" },
  targetAudience: "",
  emotionalApeals: [],
});

describe("productDescription", () => {
  it("lee descriptionHtml, el campo que Shopify sincroniza", () => {
    expect(productDescription({ descriptionHtml: "<p>Heavy <b>cotton</b></p>" })).toBe("Heavy cotton");
    expect(productDescription({ description: "x" })).toBe("");
    expect(productDescription(null)).toBe("");
  });
});

describe("buildCreativePrompt", () => {
  it("lleva la ficha, las reseñas y los temas", () => {
    const p = buildCreativePrompt(brief, "English");
    for (const s of ["2 crewnecks for $100", "(5★) Super heavy", "calidad de la tela", "Escribe en English"]) expect(p).toContain(s);
  });
});

describe("backedIdeas", () => {
  const keep = (text: string, hook: string) => backedIdeas([idea(text, hook)], brief).length === 1;
  it("acepta lo que está en el material", () => {
    expect(keep("Get 2 for $100", "“My son never takes it off”")).toBe(true);
    expect(keep("Wear the statement", "“Money Is King” says it all")).toBe(true);
  });
  it("descarta números, citas inventadas e ideas vacías", () => {
    expect(keep("70% off today", "Hurry")).toBe(false);
    expect(keep("Loved by all", "“Best hoodie in New York”")).toBe(false);
    expect(keep("", "Hook")).toBe(false);
  });
});

// Respuesta real de producción (2026-12-26) que hacía fallar "Generar 3 ideas": frase antes del JSON.
const REAL = `No tengo reseñas ni datos de clientes para este producto, así que los conceptos se basan únicamente en la descripción proporcionada, sin inventar opiniones, resultados ni atributos no mencionados.

\`\`\`json
[
  {
    "headline": { "text": "Visionary Art Meets Street Philosophy", "hook": "Money Is King isn't just a phrase—it's a statement on your back.", "cta": "Shop the Statement" },
    "concepts": { "image": "Close-up of the back print", "video": "Slow pan, 2-for-$100 deal laid out" },
    "targetAudience": "Streetwear enthusiasts",
    "emotionalApeals": ["self-expression", "status", "rebellion"]
  },
  {
    "headline": { "text": "Two Colors, One Mindset: Money Is King", "hook": "Why choose one when you can mix sizes and colors for $100?", "cta": "Build Your Bundle" },
    "concepts": { "image": "Flat lay", "video": "Text overlay: '2 Crewnecks, $100'" },
    "targetAudience": "Budget-conscious streetwear shoppers",
    "emotionalApeals": ["value", "practicality", "variety"]
  },
  {
    "headline": { "text": "Wear the Mindset That Built Empires", "hook": "Some logos are just logos. This one's a philosophy.", "cta": "Join 30 Deep Society" },
    "concepts": { "image": "Lifestyle shot", "video": "Short narrative" },
    "targetAudience": "Young adults",
    "emotionalApeals": ["ambition", "identity", "belonging"]
  }
]
\`\`\``;

describe("respuesta real de Claude", () => {
  it("se lee aunque traiga texto y ```json, y las 3 ideas pasan la revisión", () => {
    const ideas = parseCreativeConcepts(REAL);
    expect(ideas.map((i) => i.headline.cta)).toEqual(["Shop the Statement", "Build Your Bundle", "Join 30 Deep Society"]);
    expect(backedIdeas(ideas, { ...brief, reviews: [], praise: [] })).toHaveLength(3);
  });
  it("tolera corchetes en la frase y falla claro si no hay JSON", () => {
    expect(readJson('Nota [ojo]: {"a": [1]} listo', "object")).toEqual({ a: [1] });
    expect(readJson('Nota [ojo]: [1, 2]', "array")).toEqual([1, 2]);
    expect(() => readJson("No puedo ayudar.", "array")).toThrow("JSON válido");
  });
});
