// Hechos de un pedido para el borrador del agente. Puro (sin base de datos): probado en tests/support.test.ts.

export type OrderFacts = {
  orderId: string;
  orderName: string;
  placedAt: string; // YYYY-MM-DD
  financialStatus: string | null;
  /** true si el correo del remitente es el del cliente del pedido. */
  verified: boolean;
  /** Enviada por la propia tienda (Compras y envíos). */
  ownDispatch?: { carrier: string | null; trackingNumber: string | null } | null;
  shipments: { supplierStatus: string; fulfillmentStatus: string | null; carrier: string | null; trackingNumber: string | null }[];
};

export type LookupResult =
  | { kind: "found"; facts: OrderFacts }
  | { kind: "not_found"; orderName: string | null }
  | { kind: "none" }; // ni número ni pedidos de ese correo

/**
 * Hechos que el borrador puede usar, en texto. Si la identidad no cuadra, solo se dice que existe
 * un pedido con ese número y que hay que verificar: ni estado ni rastreo.
 */
export function factsForPrompt(result: LookupResult): string {
  if (result.kind === "none") return "No se encontró ningún pedido asociado a quien escribe ni un número de pedido en el mensaje.";
  if (result.kind === "not_found") return `El cliente menciona el pedido ${result.orderName}, pero no existe en la tienda.`;
  const f = result.facts;
  if (!f.verified) {
    return `Existe un pedido ${f.orderName}, pero el correo o teléfono de quien escribe no coincide con el del cliente del pedido. No compartas estado ni rastreo: pide que escriba desde el correo o el teléfono de la compra.`;
  }
  const lines = [`Pedido ${f.orderName}, hecho el ${f.placedAt}. Estado de pago: ${f.financialStatus ?? "desconocido"}.`];
  if (f.ownDispatch) {
    const n = f.ownDispatch.trackingNumber;
    lines.push(`La tienda ya marcó el pedido como enviado o entregado.${n ? ` Rastreo: ${f.ownDispatch.carrier ? `${f.ownDispatch.carrier} ` : ""}${n}.` : " Sin número de rastreo."}`);
  } else if (!f.shipments.length) lines.push("Aún no hay pedido al proveedor ni envío registrado.");
  for (const s of f.shipments) {
    const track = s.trackingNumber ? ` Rastreo: ${s.carrier ? `${s.carrier} ` : ""}${s.trackingNumber}.` : " Sin número de rastreo todavía.";
    lines.push(`Proveedor: ${s.supplierStatus}; envío: ${s.fulfillmentStatus ?? "sin crear"}.${track}`);
  }
  return lines.join("\n");
}
