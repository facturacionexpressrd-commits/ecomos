// Comprobación diaria: ¿EcomOS tiene todas las órdenes que tiene Shopify? Compara cantidades de los
// últimos 55 días (Shopify comparte 60 por defecto). Si falta alguna, o hay órdenes guardadas antes de
// que se leyera el estado de envío, pide traerlas todas de nuevo. Nunca borra nada.

import { prisma } from "@/lib/db";
import { shopifyGraphQL } from "@/lib/shopify/client";
import { getStoreAccessToken } from "@/lib/shopify/token";
import { enqueueSyncStore } from "@/lib/jobs/boss";

export const CHECK_DAYS = 55;
/** Una orden recién hecha puede no haber llegado todavía: no se cuenta como faltante. */
const GRACE_MS = 15 * 60_000;

const COUNT_QUERY = /* GraphQL */ `
  query OrdersCount($query: String) {
    ordersCount(query: $query) { count precision }
  }
`;

export type OrdersCheck = { shopify: number; ecomos: number; missing: number; extra: number };

/** Pura. null si Shopify dio un estimado y no un conteo exacto (más de 10,000 órdenes). */
export function compareCounts(shopify: { count: number; precision: string }, ecomos: number): OrdersCheck | null {
  if (shopify.precision !== "EXACT") return null;
  return { shopify: shopify.count, ecomos, missing: Math.max(0, shopify.count - ecomos), extra: Math.max(0, ecomos - shopify.count) };
}

export async function verifyOrders(store: { id: string; organizationId: string; shopDomain: string }, now = new Date()) {
  const from = new Date(now.getTime() - CHECK_DAYS * 86_400_000);
  const to = new Date(now.getTime() - GRACE_MS);
  const { ordersCount } = await shopifyGraphQL<{ ordersCount: { count: number; precision: string } }>(
    store.shopDomain,
    await getStoreAccessToken(store.id),
    COUNT_QUERY,
    { query: `created_at:>='${from.toISOString()}' created_at:<='${to.toISOString()}'` }
  );
  const [ecomos, stale] = await Promise.all([
    prisma.order.count({ where: { storeId: store.id, placedAt: { gte: from, lte: to } } }),
    prisma.$queryRaw<{ n: number }[]>`
      select count(*)::int as n from "Order"
      where "storeId" = ${store.id} and "placedAt" >= ${from} and not jsonb_exists("raw", 'displayFulfillmentStatus')`,
  ]);
  const check = compareCounts(ordersCount, ecomos);
  const refetch = (check?.missing ?? 0) > 0 || (stale[0]?.n ?? 0) > 0;
  if (refetch) {
    // Sin marca de agua, la próxima sincronización trae todas las órdenes a las que hay acceso.
    await prisma.store.update({ where: { id: store.id }, data: { ordersSyncedAt: null } });
    await enqueueSyncStore({ storeId: store.id });
  }
  if (check) {
    await prisma.auditLog.create({
      data: { organizationId: store.organizationId, storeId: store.id, action: "shopify.orders_checked", metadata: check },
    });
  }
  return { check, stale: stale[0]?.n ?? 0, refetch };
}
