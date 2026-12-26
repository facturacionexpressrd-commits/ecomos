// Compras a proveedores propios: validación, costo puesto en la tienda, llegadas y qué reponer.
// Puro; probado en tests/purchasing.test.ts. Las rutas consultan y guardan.

const cents = (n: number) => Math.round(n * 100) / 100;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export type PurchaseError = "vendor" | "items" | "quantity" | "cost" | "shipping" | "date";
export type PurchaseLine = { variantId: string; quantity: number; unitCost: number };
export type PurchaseInput = { vendorId: string; items: PurchaseLine[]; shippingCost: number; expectedAt: Date | null; notes: string | null };

export const MAX_PURCHASE_LINES = 100;
const MAX_QTY = 100_000;
const MAX_COST = 1_000_000;

/** Número escrito a mano. null si está vacío o no es un número: nunca se asume 0. */
function amount(v: unknown): number | null {
  if (typeof v === "string" && !v.trim()) return null;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** "2026-12-31" a medianoche UTC; null si no existe esa fecha. */
export function parseDay(v: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : d;
}

export function parsePurchase(raw: unknown): { ok: true; value: PurchaseInput } | { ok: false; error: PurchaseError } {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const vendorId = text(o.vendorId, 60);
  if (!vendorId) return { ok: false, error: "vendor" };
  if (!Array.isArray(o.items) || o.items.length === 0 || o.items.length > MAX_PURCHASE_LINES) return { ok: false, error: "items" };

  const items: PurchaseLine[] = [];
  for (const r of o.items as unknown[]) {
    const i = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const variantId = text(i.variantId, 60);
    // Una variante por línea: repetida, el costo y lo recibido quedarían ambiguos.
    if (!variantId || items.some((x) => x.variantId === variantId)) return { ok: false, error: "items" };
    const quantity = amount(i.quantity);
    if (quantity === null || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY) return { ok: false, error: "quantity" };
    const unitCost = amount(i.unitCost);
    if (unitCost === null || unitCost < 0 || unitCost > MAX_COST) return { ok: false, error: "cost" };
    items.push({ variantId, quantity, unitCost: cents(unitCost) });
  }

  const empty = o.shippingCost === undefined || o.shippingCost === null || o.shippingCost === "";
  const shippingCost = empty ? 0 : amount(o.shippingCost);
  if (shippingCost === null || shippingCost < 0 || shippingCost > MAX_COST) return { ok: false, error: "shipping" };
  const day = text(o.expectedAt, 10);
  const expectedAt = day ? parseDay(day) : null;
  if (day && !expectedAt) return { ok: false, error: "date" };
  return { ok: true, value: { vendorId, items, shippingCost: cents(shippingCost), expectedAt, notes: text(o.notes, 1000) || null } };
}

/** Costo por unidad puesto en la tienda: precio más su parte del flete, repartido por unidades. */
export function landedCost(unitCost: number, shippingCost: number, totalUnits: number): number {
  return cents(unitCost + (totalUnits > 0 ? shippingCost / totalUnits : 0));
}

export type PurchaseStatus = "ordered" | "partial" | "received" | "cancelled";

export function statusAfter(items: { quantity: number; received: number }[]): Exclude<PurchaseStatus, "cancelled"> {
  if (items.every((i) => i.received >= i.quantity)) return "received";
  return items.some((i) => i.received > 0) ? "partial" : "ordered";
}

/** Lo que llegó ahora, por línea. null si algo no es un entero positivo o no llegó nada. */
export function parseArrivals(raw: unknown): { itemId: string; quantity: number }[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_PURCHASE_LINES) return null;
  const out: { itemId: string; quantity: number }[] = [];
  for (const r of raw as unknown[]) {
    const i = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const itemId = text(i.itemId, 60);
    const quantity = i.quantity === "" ? 0 : amount(i.quantity);
    if (!itemId || quantity === null || !Number.isInteger(quantity) || quantity < 0 || out.some((x) => x.itemId === itemId)) return null;
    if (quantity > 0) out.push({ itemId, quantity });
  }
  return out.length ? out : null;
}

export type RestockInput = {
  variantId: string;
  title: string;
  /** null = Shopify no lleva su inventario: no se opina. */
  stock: number | null;
  units30: number;
  incoming: number;
  cost: number | null;
  /** Días que tarda el último proveedor de esa variante; null si no se sabe. */
  leadTimeDays: number | null;
};
export type RestockRow = { variantId: string; title: string; stock: number; incoming: number; units30: number; suggested: number; cost: number | null };

export const DEFAULT_LEAD_DAYS = 14;
const SAFETY_DAYS = 14;
const COVER_DAYS = 30;

/**
 * Qué pedir y cuánto: variantes que se venden y no aguantan hasta que llegue un pedido hecho hoy más
 * un margen. Sugiere lo que falta para cubrir la espera y un mes de ventas. Es un promedio de 30
 * días, no una predicción.
 */
export function restockList(variants: RestockInput[]): RestockRow[] {
  return variants
    .flatMap((v) => {
      if (v.stock === null || v.units30 <= 0) return [];
      const perDay = v.units30 / 30;
      const lead = v.leadTimeDays ?? DEFAULT_LEAD_DAYS;
      const available = Math.max(0, v.stock) + v.incoming;
      if (available >= perDay * (lead + SAFETY_DAYS)) return [];
      const suggested = Math.ceil(perDay * (lead + COVER_DAYS) - available);
      return suggested > 0
        ? [{ variantId: v.variantId, title: v.title, stock: Math.max(0, v.stock), incoming: v.incoming, units30: v.units30, suggested, cost: v.cost }]
        : [];
    })
    .sort((a, b) => a.stock + a.incoming - (b.stock + b.incoming) || b.units30 - a.units30);
}
