import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { reportError } from "@/lib/alerts";
import { getT } from "@/lib/i18n/server";
import { ingestInbound } from "@/lib/support/ingest";
import { isBot, overContactLimit, parseContact } from "@/lib/support/contact";

export const maxDuration = 60;

// Recibe el formulario público /contacto/<storeId>. SIN sesión: por eso valida todo, pone topes y
// nunca responde con datos de pedidos ni dice si un correo o pedido existe. El mensaje entra a la
// Bandeja de soporte como cualquier otro: el agente deja un borrador y una persona responde.
export async function POST(req: NextRequest) {
  const t = await getT();
  const raw = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  // Al bot se le dice que sí, para que no pruebe otra cosa.
  if (isBot(raw)) return NextResponse.json({ ok: true });

  const parsed = parseContact(raw);
  if (!parsed.ok) return NextResponse.json({ error: t(`contact.err.${parsed.error}`) }, { status: 400 });
  const input = parsed.value;

  const storeId = typeof raw?.storeId === "string" ? raw.storeId : "";
  const store = await prisma.store.findFirst({ where: { id: storeId, status: { not: "pending" } }, select: { id: true } });
  if (!store) return NextResponse.json({ error: t("contact.err.invalid") }, { status: 404 });

  const now = Date.now();
  const web = (ms: number) => ({ storeId: store.id, direction: "inbound", providerId: { startsWith: "web:" }, createdAt: { gte: new Date(now - ms) } });
  const [emailHour, storeTenMinutes, storeDay] = await Promise.all([
    prisma.supportMessage.count({ where: { ...web(3_600_000), ticket: { customerEmail: input.email } } }),
    prisma.supportMessage.count({ where: web(600_000) }),
    prisma.supportMessage.count({ where: web(86_400_000) }),
  ]);
  if (overContactLimit({ emailHour, storeTenMinutes, storeDay })) {
    return NextResponse.json({ error: t("contact.err.limit") }, { status: 429, headers: { "Retry-After": "600" } });
  }

  try {
    await ingestInbound({
      storeId: store.id,
      channel: "web",
      fromEmail: input.email,
      fromName: input.name,
      subject: `${t(`contact.topic.${input.topic}`)}${input.orderName ? ` ${input.orderName}` : ""}`,
      body: input.message,
      providerId: `web:${store.id}:${input.submissionId.toLowerCase()}`,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    await reportError(err, { where: "support.contact", storeId: store.id });
    return NextResponse.json({ error: t("contact.err.fail") }, { status: 500 });
  }
}
