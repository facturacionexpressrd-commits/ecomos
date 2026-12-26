import { ClaudeAIProvider } from "./claude";
import { CreativeConceptProvider, CreativeIdea } from "./types";

export class ClaudeCreativeProvider
  extends ClaudeAIProvider
  implements CreativeConceptProvider
{
  name = "claude-creative";

  async generateConcepts(prompt: string): Promise<CreativeIdea[]> {
    // Tres conceptos completos no caben en los 1024 tokens por defecto: el JSON llegaba cortado.
    return this.parseCreativeConceptResponse(await this.callClaude(prompt, 2500));
  }

  private parseCreativeConceptResponse(response: string): CreativeIdea[] {
    try {
      let cleanedResponse = response.trim();
      if (cleanedResponse.startsWith("```json")) {
        cleanedResponse = cleanedResponse.slice(7);
      }
      if (cleanedResponse.startsWith("```")) {
        cleanedResponse = cleanedResponse.slice(3);
      }
      if (cleanedResponse.endsWith("```")) {
        cleanedResponse = cleanedResponse.slice(0, -3);
      }

      const parsed = JSON.parse(cleanedResponse.trim());

      if (!Array.isArray(parsed)) {
        throw new Error("Expected JSON array");
      }

      return parsed.map((concept) => ({
        headline: {
          text: concept.headline?.text || "",
          hook: concept.headline?.hook || "",
          cta: concept.headline?.cta || "",
        },
        concepts: {
          image: concept.concepts?.image || "",
          video: concept.concepts?.video || "",
        },
        targetAudience: concept.targetAudience || "",
        emotionalApeals: Array.isArray(concept.emotionalApeals)
          ? concept.emotionalApeals
          : [],
      }));
    } catch {
      throw new Error(`Failed to parse creative concepts: ${response}`);
    }
  }

}
