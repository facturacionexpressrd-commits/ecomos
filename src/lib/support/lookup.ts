import { prisma } from "@/lib/db";
import type { LookupResult, OrderFacts } from "./facts";

export { factsForPrompt } from "./facts";
export type { LookupResult, OrderFacts } from "./facts";

// Busca el pedido del que habla el cliente, SIEMPRE dentro de la tienda (storeId verificado por el
// servidor). Devuelve solo hechos del pedido (nada de direcciones, teléfonos ni tokens) y si la
// identidad cuadra: un número de pedido de otra persona no se comenta con quien escribe.

const sameEmail = (a: string | null | undefined, b: string) => !!a && a.trim().toLowerCase() === b.trim().toLowerCase();

export async function lookupOrder(storeId: string, senderEmail: string, orderName: string | null): Promise<LookupResult> {
  const select = {
    id: true,
    name: true,
    placedAt: true,
    financialStatus: true,
    customer: { select: { email: true } },
    supplierOrders: {
      select: {
        status: true,
        fulfillments: { select: { status: true, shipment: { select: { carrier: true, trackingNumber: true } } } },
      },
    },
  } as const;

  const order = orderName
    ? await prisma.order.findFirst({ where: { storeId, name: orderName }, select })
    : await prisma.order.findFirst({
        where: { storeId, customer: { email: { equals: senderEmail, mode: "insensitive" } } },
        orderBy: { placedAt: "desc" },
        select,
      });

  if (!order) return orderName ? { kind: "not_found", orderName } : { kind: "none" };

  return {
    kind: "found",
    facts: {
      orderId: order.id,
      orderName: order.name,
      placedAt: order.placedAt.toISOString().slice(0, 10),
      financialStatus: order.financialStatus,
      verified: sameEmail(order.customer?.email, senderEmail),
      shipments: order.supplierOrders.flatMap((so): OrderFacts["shipments"] =>
        so.fulfillments.length
          ? so.fulfillments.map((f) => ({
              supplierStatus: so.status,
              fulfillmentStatus: f.status,
              carrier: f.shipment?.carrier ?? null,
              trackingNumber: f.shipment?.trackingNumber ?? null,
            }))
          : [{ supplierStatus: so.status, fulfillmentStatus: null, carrier: null, trackingNumber: null }],
      ),
    },
  };
}
