import { AIProvider, AIGeneratedContent } from "../types";
import { askClaude, CLAUDE_MODEL, readJson } from "../ask";

/** The one Claude model every AI feature uses. Sonnet: strong writing at a fraction of Opus cost. */
export { CLAUDE_MODEL };

export class ClaudeAIProvider implements AIProvider {
  name = "claude";
  private apiKey: string;
  private model: string;

  constructor(apiKey: string, model: string = CLAUDE_MODEL) {
    this.apiKey = apiKey;
    this.model = model;
  }

  async generateProductCopy(input: {
    productTitle: string;
    productDescription?: string;
    productCategory?: string;
    targetAudience?: string;
    toneOfVoice?: string;
  }): Promise<AIGeneratedContent> {
    const prompt = this.buildProductCopyPrompt(input);
    const response = await this.callClaude(prompt);
    return this.parseProductCopyResponse(response);
  }

  async generateHeadline(input: {
    productTitle: string;
    productCategory?: string;
  }): Promise<string> {
    const prompt = `Generate a compelling, SEO-friendly headline for a ${input.productCategory || "product"} called "${input.productTitle}". The headline should be under 60 characters, engaging, and suitable for e-commerce product listings. Return only the headline.`;
    return this.callClaude(prompt);
  }

  async generateDescription(input: {
    productTitle: string;
    features?: string[];
    benefits?: string[];
    targetAudience?: string;
  }): Promise<string> {
    const featureList = input.features?.map((f) => `- ${f}`).join("\n") || "";
    const benefitList = input.benefits?.map((b) => `- ${b}`).join("\n") || "";
    const audience = input.targetAudience || "general audience";

    const prompt = `Write a compelling product description for "${input.productTitle}" aimed at ${audience}.

Features:
${featureList || "Not provided"}

Benefits:
${benefitList || "Not provided"}

Create a description that:
1. Starts with a hook about the main benefit
2. Covers key features
3. Addresses customer pain points
4. Includes a call-to-action
5. Is 150-200 words

Return only the description.`;

    return this.callClaude(prompt);
  }

  private buildProductCopyPrompt(input: {
    productTitle: string;
    productDescription?: string;
    productCategory?: string;
    targetAudience?: string;
    toneOfVoice?: string;
  }): string {
    const category = input.productCategory || "product";
    const audience = input.targetAudience || "general audience";
    const tone = input.toneOfVoice || "professional yet approachable";
    const existingDesc = input.productDescription
      ? `Existing description: ${input.productDescription}`
      : "";

    return `Generate e-commerce product copy for:
Product: "${input.productTitle}"
Category: ${category}
Target Audience: ${audience}
Tone: ${tone}
${existingDesc}

Return a JSON object with:
{
  "headline": "SEO-friendly headline (max 60 chars)",
  "description": "Product description (150-200 words)",
  "bulletPoints": ["Point 1", "Point 2", "Point 3"],
  "seoKeywords": ["keyword1", "keyword2", "keyword3"],
  "confidence": 0.85
}

Return ONLY valid JSON, no markdown formatting.`;
  }

  private parseProductCopyResponse(response: string): AIGeneratedContent {
    const parsed = readJson(response, "object") as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === "string" ? v : "");
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    // Guardar un copy vacío como si fuera una sugerencia confunde más que un error.
    if (!text(parsed.headline) || !text(parsed.description)) throw new Error("El copy de Claude llegó incompleto");
    return {
      headline: text(parsed.headline),
      description: text(parsed.description),
      bulletPoints: list(parsed.bulletPoints),
      seoKeywords: list(parsed.seoKeywords),
      confidence: typeof parsed.confidence === "number" ? parsed.confidence : 0.8,
    };
  }

  protected callClaude(prompt: string, maxTokens = 1500): Promise<string> {
    return askClaude({ apiKey: this.apiKey, model: this.model, prompt, maxTokens });
  }
}
