// Gasto de pauta de TODOS los canales para el P&L: Meta (MetaSpendDaily, sincronizado) + los demás
// (AdSpendDaily: TikTok, Google… cargados a mano o por CSV). Devuelve filas por día y canal; quien
// llama las suma igual que antes. El Spend Guard y las anomalías de pauta siguen solo con Meta,
// porque solo allí EcomOS puede proponer recortes.

export const AD_CHANNELS = ["tiktok", "google", "otro"] as const;
export type AdChannel = (typeof AD_CHANNELS)[number];
export const CHANNEL_LABEL: Record<string, string> = { meta: "Meta", tiktok: "TikTok", google: "Google Ads", otro: "Otro" };

/** Total por canal, en el orden Meta primero. */
export function spendByChannel(rows: { channel: string; spend: number }[]): { channel: string; spend: number }[] {
  const map = new Map<string, number>();
  for (const r of rows) map.set(r.channel, (map.get(r.channel) ?? 0) + r.spend);
  return Array.from(map.entries())
    .map(([channel, spend]) => ({ channel, spend: Math.round(spend * 100) / 100 }))
    .sort((a, b) => (a.channel === "meta" ? -1 : b.channel === "meta" ? 1 : b.spend - a.spend));
}

export type SpendImportRow = { channel: AdChannel; date: string; spend: number; conversions: number | null; revenue: number | null };

const num = (s: string | undefined): number | null => {
  if (s === undefined) return null;
  const clean = s.replace(/[^\d.,-]/g, "");
  if (!clean) return null;
  // "1.234,56" → 1234.56; "1,234.56" → 1234.56
  const normalized = clean.includes(",") && clean.lastIndexOf(",") > clean.lastIndexOf(".") ? clean.replace(/\./g, "").replace(",", ".") : clean.replace(/,/g, "");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
};

/**
 * Lee "fecha,gasto[,conversiones,ventas]" por línea (exportación diaria de TikTok o Google Ads,
 * o escrito a mano). Acepta encabezado, separador , ; o tab, fechas YYYY-MM-DD o DD/MM/YYYY.
 * Devuelve filas válidas y los números de línea que no se pudieron leer.
 */
export function parseSpendCsv(text: string, channel: AdChannel): { rows: SpendImportRow[]; bad: number[] } {
  const rows: SpendImportRow[] = [];
  const bad: number[] = [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    // Con ; o tab, la coma es decimal ("1.234,56"); si no, la coma separa columnas.
    const parts = /[;\t]/.test(line) ? line.split(/[;\t]/) : line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
    const cells = parts.map((c) => c.replace(/^"|"$/g, "").trim());
    const iso = cells[0].match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const dmy = cells[0].match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const date = iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : dmy ? `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}` : null;
    const spend = num(cells[1]);
    if (!date || spend === null || spend < 0 || Number.isNaN(Date.parse(date))) {
      if (i > 0 || /\d/.test(cells[0])) bad.push(i + 1); // la primera línea sin números es encabezado
      return;
    }
    const conv = num(cells[2]);
    rows.push({ channel, date, spend, conversions: conv === null ? null : Math.round(conv), revenue: num(cells[3]) });
  });
  return { rows, bad };
}
