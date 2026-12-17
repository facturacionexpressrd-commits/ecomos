// P&L de un periodo (p. ej. últimos 7 días) a partir de las filas nocturnas de DailyFinancialMetric
// y del gasto diario de Meta. Funciones puras: la página consulta, aquí solo se suma.
//
// Ojo: ingresos y gasto se suman sobre la MISMA ventana. Mezclar un día de ingresos con siete de
// pauta da una utilidad falsa.

export type MetricDay = {
  date: Date;
  grossRevenue: number;
  refunds: number;
  fees: number;
  cogs: number;
};

export type SpendDay = { date: Date; spend: number };

export type PeriodPnl = {
  revenue: number;
  refunds: number;
  fees: number;
  cogs: number;
  adSpend: number;
  netProfit: number;
  /** null cuando no hubo ingresos: un margen sobre cero no significa nada. */
  marginPct: number | null;
  /** Utilidad neta por día, ordenada por fecha. Días sin métrica pero con gasto cuentan en negativo. */
  daily: { day: string; revenue: number; net: number }[];
};

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildPeriodPnl(days: MetricDay[], spend: SpendDay[]): PeriodPnl {
  const byDay = new Map<string, { revenue: number; costs: number }>();
  const bucket = (k: string) => {
    let b = byDay.get(k);
    if (!b) {
      b = { revenue: 0, costs: 0 };
      byDay.set(k, b);
    }
    return b;
  };

  let revenue = 0;
  let refunds = 0;
  let fees = 0;
  let cogs = 0;
  for (const d of days) {
    revenue += d.grossRevenue;
    refunds += d.refunds;
    fees += d.fees;
    cogs += d.cogs;
    const b = bucket(dayKey(d.date));
    b.revenue += d.grossRevenue;
    b.costs += d.refunds + d.fees + d.cogs;
  }

  let adSpend = 0;
  for (const s of spend) {
    adSpend += s.spend;
    bucket(dayKey(s.date)).costs += s.spend;
  }

  const netProfit = revenue - refunds - fees - cogs - adSpend;

  return {
    revenue: round2(revenue),
    refunds: round2(refunds),
    fees: round2(fees),
    cogs: round2(cogs),
    adSpend: round2(adSpend),
    netProfit: round2(netProfit),
    marginPct: revenue > 0 ? Math.round((netProfit / revenue) * 1000) / 10 : null,
    daily: Array.from(byDay.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([day, b]) => ({ day, revenue: round2(b.revenue), net: round2(b.revenue - b.costs) })),
  };
}

export type SoldLine = {
  productId: string;
  title: string;
  quantity: number;
  netAmount: number;
  /** Costo unitario del variante; null si nadie lo ha cargado. */
  unitCost: number | null;
};

export type ProductMargin = {
  productId: string;
  title: string;
  units: number;
  revenue: number;
  productCost: number;
  /** Ingreso menos costo de producto. Antes de pauta, comisiones y devoluciones. */
  grossProfit: number;
  /** Alguna línea no tenía costo: grossProfit está sobrestimado y la UI debe decirlo. */
  missingCost: boolean;
};

export function productMargins(lines: SoldLine[]): ProductMargin[] {
  const map = new Map<string, ProductMargin>();
  for (const l of lines) {
    const cur =
      map.get(l.productId) ??
      { productId: l.productId, title: l.title, units: 0, revenue: 0, productCost: 0, grossProfit: 0, missingCost: false };
    cur.units += l.quantity;
    cur.revenue += l.netAmount;
    if (l.unitCost === null) cur.missingCost = true;
    else cur.productCost += l.unitCost * l.quantity;
    map.set(l.productId, cur);
  }
  return Array.from(map.values())
    .map((m) => ({
      ...m,
      revenue: round2(m.revenue),
      productCost: round2(m.productCost),
      grossProfit: round2(m.revenue - m.productCost),
    }))
    .sort((a, b) => b.revenue - a.revenue);
}
