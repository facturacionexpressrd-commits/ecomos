import { describe, expect, it } from "vitest";
import { backedIdeas, buildCreativePrompt, type CreativeBrief } from "@/lib/ai/creative-brief";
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
