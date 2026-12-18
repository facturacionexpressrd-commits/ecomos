import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { reportError } from "@/lib/alerts";
import { verifyWebhookSignature } from "@/lib/support/signature";
import { storeIdFromRecipients } from "@/lib/support/classify";
import { ingestInbound } from "@/lib/support/ingest";

// Webhook "email.received" de Resend. Sin sesión: se autentica con la firma (RESEND_WEBHOOK_SECRET).
// El evento trae solo metadatos; el cuerpo se pide a la API de recepción de Resend con la API key.
// La tienda sale del destinatario soporte-<storeId>@… y debe existir y estar conectada.

type ReceivedEvent = { type?: string; data?: { email_id?: string; from?: string; to?: string[]; subject?: string } };
type ReceivedEmail = { id?: string; from?: string; to?: string[]; subject?: string; text?: string | null; html?: string | null; headers?: Record<string, string> };

const htmlToText = (html: string) =>
  html
    .replace(/<(br|\/p|\/div)\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

function parseFrom(raw: string): { email: string; name: string | null } {
  const m = raw.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { email: m[2].trim().toLowerCase(), name: m[1].trim() || null };
  return { email: raw.trim().toLowerCase(), name: null };
}

export async function POST(req: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const apiKey = process.env.RESEND_API_KEY;
  if (!secret || !apiKey) return NextResponse.json({ error: "Not configured" }, { status: 503 });

  const raw = await req.text();
  const ok = verifyWebhookSignature({
    secret,
    id: req.headers.get("svix-id"),
    timestamp: req.headers.get("svix-timestamp"),
    signature: req.headers.get("svix-signature"),
    body: raw,
  });
  if (!ok) return NextResponse.json({ error: "Invalid signature" }, { status: 401 });

  let event: ReceivedEvent;
  try {
    event = JSON.parse(raw) as ReceivedEvent;
  } catch {
    return NextResponse.json({ error: "Bad payload" }, { status: 400 });
  }
  if (event.type !== "email.received" || !event.data?.email_id) return NextResponse.json({ ignored: true });

  const storeId = storeIdFromRecipients(event.data.to ?? []);
  if (!storeId) return NextResponse.json({ ignored: "no store address" });
  const store = await prisma.store.findFirst({ where: { id: storeId }, select: { id: true } });
  if (!store) return NextResponse.json({ ignored: "unknown store" });

  try {
    const res = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(event.data.email_id)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    // 5xx para que Resend reintente: el correo queda guardado en Resend mientras tanto.
    if (!res.ok) return NextResponse.json({ error: `Resend ${res.status}` }, { status: 502 });
    const email = (await res.json()) as ReceivedEmail;

    const from = parseFrom(email.headers?.from ?? email.from ?? event.data.from ?? "");
    if (!from.email.includes("@")) return NextResponse.json({ ignored: "no sender" });
    // No responder a robots: rebotes, no-reply y listas.
    if (/^(mailer-daemon|postmaster|no-?reply|noreply)@/i.test(from.email)) return NextResponse.json({ ignored: "automated sender" });

    const body = email.text?.trim() || (email.html ? htmlToText(email.html) : "");
    const result = await ingestInbound({
      storeId: store.id,
      channel: "email",
      fromEmail: from.email,
      fromName: from.name,
      subject: email.subject ?? event.data.subject ?? "(sin asunto)",
      body: body || "(mensaje vacío)",
      providerId: `resend:${event.data.email_id}`,
    });
    return NextResponse.json({ ok: true, duplicate: result.duplicate });
  } catch (err) {
    await reportError(err, { where: "support.inbound.resend", storeId: store.id });
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
