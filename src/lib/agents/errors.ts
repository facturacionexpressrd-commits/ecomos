// Aparte para que tools.ts y write-tools.ts no se importen en círculo.
export class ToolInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolInputError";
  }
}
