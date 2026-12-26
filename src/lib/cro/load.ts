import { prisma } from "@/lib/db";
import { checkProduct, rankProducts } from "./checks";
import { makeT, type T } from "@/lib/i18n";

// Carga el catálogo de una tienda y lo pasa por las reglas de conversión. Lo usan la página de
// Conversión y el brief de la mañana, para que ambos cuenten lo mismo.

const toNum = (d: { toNumber: () => number } | null | undefined) => (d ? d.toNumber() : null);
const compareAt = (raw: unknown): number | null => {
  const v = raw && typeof raw === "object" ? (raw as { compareAtPrice?: unknown }).compareAtPrice : null;
  const n = typeof v === "string" || typeof v === "number" ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

export async function loadCroResults(storeId: string, now: Date = new Date(), t: T = makeT("es")) {
  const since = new Date(now);
  since.setUTCDate(since.getUTCDate() - 30);
  const [products, sold] = await Promise.all([
    prisma.product.findMany({
      where: { storeId, NOT: { status: "ARCHIVED" } },
      take: 300,
      select: {
        id: true,
        title: true,
        status: true,
        raw: true,
        variants: { select: { id: true, price: true, cost: true, raw: true, inventoryLevels: { select: { available: true } } } },
      },
    }),
    prisma.orderLineItem.findMany({
      where: { storeId, variantId: { not: null }, order: { placedAt: { gte: since } } },
      select: { variantId: true, quantity: true, netAmount: true },
    }),
  ]);
  const soldByVariant = new Map<string, typeof sold>();
  for (const s of sold) soldByVariant.set(s.variantId!, [...(soldByVariant.get(s.variantId!) ?? []), s]);

  return rankProducts(
    products.map((p) => {
      const sales30d = p.variants.flatMap((v) =>
        (soldByVariant.get(v.id) ?? []).map((l) => ({
          quantity: l.quantity,
          netAmount: l.netAmount.toNumber(),
          listPrice: toNum(v.price),
          cost: toNum(v.cost),
        }))
      );
      const unitsSold30d = sales30d.reduce((s, l) => s + l.quantity, 0);
      return {
        ...checkProduct({
          id: p.id,
          title: p.title,
          status: p.status,
          raw: p.raw,
          unitsSold30d,
          sales30d,
          variants: p.variants.map((v) => ({
            price: toNum(v.price),
            cost: toNum(v.cost),
            compareAtPrice: compareAt(v.raw),
            available: v.inventoryLevels.length ? v.inventoryLevels.reduce((s, l) => s + l.available, 0) : null,
          })),
        }, t),
        unitsSold30d,
      };
    }),
  );
}
