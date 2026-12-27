import { prisma } from "@/lib/db";
import { dayKey } from "@/lib/day";
import type { LookupResult, OrderFacts } from "./facts";
import { normalizePhone } from "./whatsapp";

export { factsForPrompt } from "./facts";
export type { LookupResult, OrderFacts } from "./facts";

// Busca el pedido del que habla el cliente, SIEMPRE dentro de la tienda (storeId verificado por el
// servidor). Devuelve solo hechos del pedido (nada de direcciones, teléfonos ni tokens) y si la
// identidad cuadra: un número de pedido de otra persona no se comenta con quien escribe.

const sameEmail = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
const phoneOf = (raw: unknown) => normalizePhone(raw && typeof raw === "object" ? String((raw as { phone?: unknown }).phone ?? "") : null);

/** Quién escribe: correo (email) o teléfono de WhatsApp en dígitos (sin "+"). */
export type Sender = { email?: string | null; phone?: string | null };

export async function lookupOrder(storeId: string, sender: Sender, orderName: string | null): Promise<LookupResult> {
  const select = {
    id: true,
    name: true,
    placedAt: true,
    financialStatus: true,
    customer: { select: { email: true, raw: true } },
    dispatch: { select: { carrier: true, trackingNumber: true } },
    supplierOrders: {
      select: {
        status: true,
        fulfillments: { select: { status: true, shipment: { select: { carrier: true, trackingNumber: true } } } },
      },
    },
  } as const;

  const order = orderName
    ? await prisma.order.findFirst({ where: { storeId, name: orderName }, select })
    : sender.email
      ? await prisma.order.findFirst({
          where: { storeId, customer: { email: { equals: sender.email, mode: "insensitive" } } },
          orderBy: { placedAt: "desc" },
          select,
        })
      : sender.phone
        ? await prisma.order.findFirst({
            where: { storeId, customer: { raw: { path: ["phone"], equals: `+${sender.phone}` } } },
            orderBy: { placedAt: "desc" },
            select,
          })
        : null;

  if (!order) return orderName ? { kind: "not_found", orderName } : { kind: "none" };

  return {
    kind: "found",
    facts: {
      orderId: order.id,
      orderName: order.name,
      placedAt: dayKey(order.placedAt),
      financialStatus: order.financialStatus,
      verified: sameEmail(order.customer?.email, sender.email) || (!!sender.phone && phoneOf(order.customer?.raw) === sender.phone),
      ownDispatch: order.dispatch,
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
