// QC Agent: productos con muchas unidades reembolsadas o reseñas malas. Un reembolso no prueba un
// defecto: es una señal para revisar. Puro; probado en tests/agents-growth.test.ts.

export type QualityProduct = { id: string; title: string; sold: number; refunded: number; lowReviews: number };
export type QualityRow = QualityProduct & { refundPct: number | null };

export function flagQuality(products: QualityProduct[]): QualityRow[] {
  return products
    .map((p) => ({ ...p, refundPct: p.sold > 0 ? Math.round((p.refunded / p.sold) * 100) : null }))
    .filter((p) => (p.refunded >= 2 && (p.refundPct ?? 0) >= 10) || p.lowReviews >= 2)
    .sort((a, b) => (b.refundPct ?? 0) - (a.refundPct ?? 0) || b.lowReviews - a.lowReviews);
}
