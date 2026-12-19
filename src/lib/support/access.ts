import { prisma } from "@/lib/db";
import { createClient } from "@/lib/supabase/server";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";

// Autoriza una acción sobre un mensaje o ticket de soporte: la tienda sale de la fila (nunca del
// navegador) y quien llama debe tener approvals:decide en esa tienda, porque enviar a un cliente
// es decidir. Devuelve null si no hay sesión o no tiene permiso.

export async function authorizeTicket(ticketId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized", status: 401 } as const;

  const ticket = await prisma.supportTicket.findUnique({
    where: { id: ticketId },
    select: { id: true, storeId: true, channel: true, customerEmail: true, customerPhone: true, subject: true, store: { select: { organizationId: true, name: true } } },
  });
  if (!ticket) return { error: "Not found", status: 404 } as const;

  const grants = await loadStoreAccessGrants(user.id);
  if (!hasCapability(grants, ticket.storeId, CAPABILITIES.approvalsDecide)) return { error: "Access denied", status: 403 } as const;
  return { user, ticket } as const;
}
