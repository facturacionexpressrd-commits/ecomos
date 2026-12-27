// Alertas diarias (Anomaly Agent / Spend Guard): compara AYER con el promedio de los 7 días
// anteriores. Pura y conservadora: cada regla exige una base mínima para no gritar por ruido.

export type DaySeries = {
  /** YYYY-MM-DD (día de RD, igual que DailyFinancialMetric). */
  day: string;
  orders: number;
  revenue: number;
  refunds: number;
  adSpend: number;
};

export type AnomalyType = "sales_drop" | "no_sales" | "refund_spike" | "spend_spike" | "spend_no_sales" | "sales_spike";
export type Anomaly = { type: AnomalyType; severity: "alert" | "info"; message: string };

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (n: number) => `${Math.round(n * 100)}%`;

/**
 * `series` trae un elemento por día (los días sin datos con ceros), ordenado de más viejo a
 * más reciente, y el ÚLTIMO es ayer (el día de hoy aún no está completo y no se incluye).
 */
export function detectAnomalies(series: DaySeries[], fmt: (n: number) => string): Anomaly[] {
  if (series.length < 4) return [];
  const y = series[series.length - 1];
  const base = series.slice(Math.max(0, series.length - 8), series.length - 1);
  const baseOrders = avg(base.map((d) => d.orders));
  const baseSpend = avg(base.map((d) => d.adSpend));
  const baseRevenue = base.reduce((s, d) => s + d.revenue, 0);
  const baseRefundRate = baseRevenue > 0 ? base.reduce((s, d) => s + d.refunds, 0) / baseRevenue : 0;
  const out: Anomaly[] = [];

  if (baseOrders >= 3) {
    if (y.orders === 0) {
      out.push({ type: "no_sales", severity: "alert", message: `Ayer no hubo ventas; el promedio de la semana es ${baseOrders.toFixed(1)} órdenes por día.` });
    } else if (y.orders <= baseOrders * 0.4) {
      out.push({
        type: "sales_drop",
        severity: "alert",
        message: `Las ventas cayeron: ${y.orders} órdenes ayer contra ${baseOrders.toFixed(1)} de promedio (−${pct(1 - y.orders / baseOrders)}).`,
      });
    } else if (y.orders >= baseOrders * 2) {
      out.push({ type: "sales_spike", severity: "info", message: `Buen día: ${y.orders} órdenes ayer, el doble del promedio (${baseOrders.toFixed(1)}).` });
    }
  }

  const refundRate = y.revenue > 0 ? y.refunds / y.revenue : 0;
  if (y.refunds >= 20 && refundRate >= 0.15 && refundRate >= baseRefundRate * 2) {
    out.push({
      type: "refund_spike",
      severity: "alert",
      message: `Devoluciones altas: ${fmt(y.refunds)} ayer (${pct(refundRate)} de las ventas; normal ${pct(baseRefundRate)}).`,
    });
  }

  if (baseSpend >= 10 && y.adSpend >= baseSpend * 2) {
    out.push({ type: "spend_spike", severity: "alert", message: `La pauta se disparó: ${fmt(y.adSpend)} ayer contra ${fmt(baseSpend)} de promedio diario.` });
  }

  if (y.adSpend >= 20 && y.orders === 0 && baseOrders < 3) {
    out.push({ type: "spend_no_sales", severity: "alert", message: `Se gastaron ${fmt(y.adSpend)} en pauta ayer sin ninguna venta.` });
  }

  return out;
}

/** Rellena los días faltantes con ceros para que la serie sea continua. */
export function fillDays(from: Date, days: number, rows: Map<string, Omit<DaySeries, "day">>): DaySeries[] {
  const out: DaySeries[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(from);
    d.setUTCDate(d.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    out.push({ day: key, ...(rows.get(key) ?? { orders: 0, revenue: 0, refunds: 0, adSpend: 0 }) });
  }
  return out;
}
