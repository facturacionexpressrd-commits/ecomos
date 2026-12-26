import { readJson } from "../ask";
import { ClaudeAIProvider } from "./claude";
import { CreativeConceptProvider, CreativeIdea } from "./types";

export class ClaudeCreativeProvider
  extends ClaudeAIProvider
  implements CreativeConceptProvider
{
  name = "claude-creative";

  async generateConcepts(prompt: string): Promise<CreativeIdea[]> {
    // Tres conceptos completos no caben en los 1024 tokens por defecto: el JSON llegaba cortado.
    return parseCreativeConcepts(await this.callClaude(prompt, 2500));
  }
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

export function parseCreativeConcepts(response: string): CreativeIdea[] {
  const parsed = readJson(response, "array") as Record<string, Record<string, unknown> | unknown>[];
  return parsed.map((concept) => {
    const headline = (concept?.headline ?? {}) as Record<string, unknown>;
    const concepts = (concept?.concepts ?? {}) as Record<string, unknown>;
    return {
      headline: { text: str(headline.text), hook: str(headline.hook), cta: str(headline.cta) },
      concepts: { image: str(concepts.image), video: str(concepts.video) },
      targetAudience: str(concept?.targetAudience),
      emotionalApeals: Array.isArray(concept?.emotionalApeals) ? concept.emotionalApeals.filter((x): x is string => typeof x === "string") : [],
    };
  });
}
