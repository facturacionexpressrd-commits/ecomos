// Cash Flow Agent: cuánto efectivo quedaría si el ritmo de los últimos 14 días se mantiene. El saldo y
// los gastos fijos los escribe una persona (EcomOS no se conecta al banco). Es un promedio, no una
// predicción. Puro; probado en tests/cash-flow.test.ts.

export const CASH_AUDIT_ACTION = "cash.updated";
export const STALE_AFTER_DAYS = 14;
const HORIZONS = [30, 60, 90] as const;
const MAX = 1_000_000_000;

export type CashInput = { balance: number; monthlyFixed: number };
export type CashFlow = {
  points: { days: number; cash: number }[];
  dailyChange: number;
  /** Días hasta quedar en cero; null si a este ritmo no se agota. */
  runwayDays: number | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Montos escritos a mano. El saldo puede ser negativo (sobregiro); los gastos fijos no. */
export function parseCash(raw: { balance?: unknown; monthlyFixed?: unknown }): CashInput | null {
  const amount = (v: unknown) => {
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
    return Number.isFinite(n) && Math.abs(n) <= MAX ? r2(n) : null;
  };
  const balance = amount(raw.balance);
  const monthlyFixed = amount(raw.monthlyFixed);
  return balance === null || monthlyFixed === null || monthlyFixed < 0 ? null : { balance, monthlyFixed };
}

export function projectCash(i: CashInput & { avgDailyNet: number }): CashFlow {
  const daily = i.avgDailyNet - i.monthlyFixed / 30;
  return {
    points: HORIZONS.map((days) => ({ days, cash: r2(i.balance + daily * days) })),
    dailyChange: r2(daily),
    runwayDays: i.balance <= 0 ? 0 : daily < 0 ? Math.floor(i.balance / -daily) : null,
  };
}

export function readCash(metadata: unknown): CashInput | null {
  return parseCash((metadata && typeof metadata === "object" ? metadata : {}) as Record<string, unknown>);
}
