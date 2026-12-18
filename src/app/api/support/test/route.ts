import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { ingestInbound } from "@/lib/support/ingest";
import { prisma } from "@/lib/db";

// Simula un correo de cliente para probar el agente sin configurar Resend. El ticket queda en el
// canal "test": su respuesta nunca se envía a nadie.

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown; fromEmail?: unknown; subject?: unknown; body?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const fromEmail = typeof input.fromEmail === "string" ? input.fromEmail.trim().toLowerCase() : "";
  const subject = typeof input.subject === "string" ? input.subject.trim().slice(0, 300) : "";
  const body = typeof input.body === "string" ? input.body.trim().slice(0, 4000) : "";
  if (!storeId || !/^[^\s@]+@[^\s@]+$/.test(fromEmail) || !subject || !body) {
    return NextResponse.json({ error: "Completa correo, asunto y mensaje" }, { status: 400 });
  }

  const grants = await loadStoreAccessGrants(user.id);
  if (!hasCapability(grants, storeId, CAPABILITIES.approvalsDecide)) return NextResponse.json({ error: "Access denied" }, { status: 403 });
  // Cada prueba llama a Claude: máximo 10 por tienda cada 10 minutos.
  const recent = await prisma.supportMessage.count({
    where: { storeId, direction: "inbound", providerId: { startsWith: "test:" }, createdAt: { gte: new Date(Date.now() - 10 * 60_000) } },
  });
  if (recent >= 10) return NextResponse.json({ error: "Demasiadas pruebas seguidas. Espera un momento." }, { status: 429 });

  const result = await ingestInbound({
    storeId,
    channel: "test",
    fromEmail,
    fromName: null,
    subject,
    body,
    providerId: `test:${crypto.randomUUID()}`,
  });
  return NextResponse.json({ ok: true, ticketId: result.ticketId });
}
