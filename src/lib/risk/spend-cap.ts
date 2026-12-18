// Spend Guard: reglas puras del límite diario de pauta. Sin base de datos.

export type CampaignBudget = { campaignId: string; name: string; adSetId: string; budgetCents: number };
export type BudgetCut = CampaignBudget & { toCents: number };

/** Meta no acepta presupuestos diarios por debajo de ~1 unidad de la moneda. */
const MIN_BUDGET_CENTS = 100;

/**
 * Si los presupuestos diarios activos suman más que el límite, propone bajar cada uno en la misma
 * proporción para que el total quepa. Devuelve [] si ya caben.
 */
export function proposeCuts(capAmount: number, campaigns: CampaignBudget[]): BudgetCut[] {
  const capCents = Math.round(capAmount * 100);
  const total = campaigns.reduce((s, c) => s + c.budgetCents, 0);
  if (capCents <= 0 || total <= capCents) return [];
  const factor = capCents / total;
  return campaigns
    .map((c) => ({ ...c, toCents: Math.max(MIN_BUDGET_CENTS, Math.floor(c.budgetCents * factor)) }))
    .filter((c) => c.toCents < c.budgetCents);
}

/** ¿Una subida de presupuesto dejaría el total por encima del límite? (para el recomendador). */
export function increaseBreaksCap(capAmount: number | null, totalCents: number, fromCents: number, toCents: number): boolean {
  if (capAmount === null) return false;
  return totalCents - fromCents + toCents > Math.round(capAmount * 100);
}

/** Acepta un límite escrito por una persona: número positivo con 2 decimales, o vacío = sin límite. */
export function parseCap(input: unknown): { ok: true; cap: number | null } | { ok: false; error: string } {
  if (input === null || input === undefined || input === "") return { ok: true, cap: null };
  const n = typeof input === "number" ? input : Number(input);
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) return { ok: false, error: "El límite debe ser un monto mayor que 0." };
  return { ok: true, cap: Math.round(n * 100) / 100 };
}
