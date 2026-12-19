import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { reportError } from "@/lib/alerts";
import { parseWhatsAppWebhook, verifyMetaSignature } from "@/lib/support/whatsapp";
import { ingestInbound } from "@/lib/support/ingest";

// Webhook de WhatsApp Business (Cloud API). Sin sesión: Meta lo verifica con WHATSAPP_VERIFY_TOKEN
// (GET) y firma cada POST con el App Secret (META_APP_SECRET). La tienda sale del phone_number_id.
// El agente solo deja borradores: nada se responde sin que una persona lo envíe.

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (expected && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === expected) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

export async function POST(req: NextRequest) {
  const secret = process.env.META_APP_SECRET;
  if (!secret) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const raw = await req.text();
  if (!verifyMetaSignature(secret, raw, req.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad payload" }, { status: 400 });
  }

  const messages = parseWhatsAppWebhook(payload);
  if (!messages.length) return NextResponse.json({ ok: true }); // estados de entrega/lectura

  const channels = await prisma.whatsAppChannel.findMany({
    where: { phoneNumberId: { in: Array.from(new Set(messages.map((m) => m.phoneNumberId))) } },
    select: { storeId: true, phoneNumberId: true },
  });
  const storeOf = new Map(channels.map((c) => [c.phoneNumberId, c.storeId]));

  let failed = false;
  for (const m of messages) {
    const storeId = storeOf.get(m.phoneNumberId);
    if (!storeId) continue; // número no conectado a ninguna tienda
    try {
      await ingestInbound({
        storeId,
        channel: "whatsapp",
        fromEmail: null,
        fromPhone: m.from,
        fromName: m.name,
        subject: "WhatsApp",
        body: m.text || "(mensaje vacío)",
        providerId: `wa:${m.messageId}`,
      });
    } catch (err) {
      failed = true;
      await reportError(err, { where: "support.inbound.whatsapp", storeId });
    }
  }
  // 500 hace que Meta reintente; ingestInbound ignora los mensajes ya guardados.
  return NextResponse.json({ ok: !failed }, { status: failed ? 500 : 200 });
}
