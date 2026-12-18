// Proyección a 14 días (Cash Flow / Forecast Agent): si el ritmo de los últimos 14 días se mantiene,
// cuánto entra en ventas, cuánto pide la pauta y cuánta utilidad neta queda. Es un promedio, no una
// predicción: la UI lo dice. Sin saldo bancario, EcomOS no puede proyectar caja en el banco.

export type Projection = {
  days: number;
  basisDays: number;
  avgDailyRevenue: number;
  avgDailyAdSpend: number;
  avgDailyNet: number;
  revenue: number;
  adSpend: number;
  net: number;
  /** Días de la base con ventas: con muy pocos, la proyección no significa mucho. */
  activeDays: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function projectNext(
  daily: { revenue: number; net: number; adSpend: number }[],
  basisDays = 14,
  days = 14
): Projection {
  const sum = (k: "revenue" | "net" | "adSpend") => daily.reduce((s, d) => s + d[k], 0);
  const avgRevenue = sum("revenue") / basisDays;
  const avgSpend = sum("adSpend") / basisDays;
  const avgNet = sum("net") / basisDays;
  return {
    days,
    basisDays,
    avgDailyRevenue: r2(avgRevenue),
    avgDailyAdSpend: r2(avgSpend),
    avgDailyNet: r2(avgNet),
    revenue: r2(avgRevenue * days),
    adSpend: r2(avgSpend * days),
    net: r2(avgNet * days),
    activeDays: daily.filter((d) => d.revenue > 0).length,
  };
}
