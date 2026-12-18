import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { DraftEditor, CloseTicketButton, TestMessageForm, WhatsAppConnect } from "@/components/support/DraftEditor";
import { inboundAddress } from "@/lib/support/classify";

// Bandeja de soporte (Customer Service Agent). Los correos de clientes entran por Resend, el agente
// busca el pedido y deja un borrador; una persona lo revisa y lo envía. Reembolsos, devoluciones,
// cancelaciones, cambios de dirección y quejas además abren un caso en Aprobaciones.

const INTENT_LABEL: Record<string, string> = {
  where_is_my_order: "Dónde está mi pedido",
  refund: "Reembolso",
  return: "Devolución / cambio",
  cancel: "Cancelación",
  address_change: "Cambio de dirección",
  complaint: "Queja",
  product_question: "Pregunta de producto",
  other: "Otro",
};

const STATUS_LABEL: Record<string, string> = { open: "Pendiente", answered: "Respondido", closed: "Cerrado" };

const fmt = (d: Date) => d.toLocaleString("es-DO", { timeZone: "America/Santo_Domingo", dateStyle: "medium", timeStyle: "short" });

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ store?: string; ticket?: string; ver?: string }> }) {
  const { store: requestedStoreId, ticket: ticketId, ver } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const grants = await loadStoreAccessGrants(user.id);
  if (grants.length === 0) redirect("/dashboard");
  const storeId = requestedStoreId && grants.some((g) => g.storeId === requestedStoreId) ? requestedStoreId : grants[0].storeId;
  // Contiene correos y mensajes de clientes: hace falta orders:read para verla.
  if (!hasCapability(grants, storeId, CAPABILITIES.ordersRead)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
        No tienes acceso a la bandeja de soporte de esta tienda.
      </div>
    );
  }
  const canDecide = hasCapability(grants, storeId, CAPABILITIES.approvalsDecide);
  const filter = ver === "todos" ? undefined : ver === "cerrados" ? "closed" : { not: "closed" };

  const [tickets, pendingDrafts] = await Promise.all([
    prisma.supportTicket.findMany({
      where: { storeId, ...(filter ? { status: filter } : {}) },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: {
        id: true,
        customerEmail: true,
        customerPhone: true,
        customerName: true,
        subject: true,
        status: true,
        intent: true,
        needsHuman: true,
        channel: true,
        updatedAt: true,
        _count: { select: { messages: { where: { status: "draft" } } } },
      },
    }),
    prisma.supportMessage.count({ where: { storeId, status: "draft" } }),
  ]);

  const selectedId = ticketId ?? tickets[0]?.id;
  const selected = selectedId
    ? await prisma.supportTicket.findFirst({
        where: { id: selectedId, storeId },
        select: {
          id: true,
          customerEmail: true,
          customerPhone: true,
          customerName: true,
          subject: true,
          status: true,
          intent: true,
          needsHuman: true,
          channel: true,
          order: { select: { name: true } },
          messages: { where: { status: { not: "discarded" } }, orderBy: { createdAt: "asc" }, select: { id: true, direction: true, status: true, body: true, createdAt: true, sentAt: true } },
        },
      })
    : null;

  const [waChannel, canConnect] = [
    await prisma.whatsAppChannel.findUnique({ where: { storeId }, select: { displayPhone: true, verifiedName: true } }),
    hasCapability(grants, storeId, CAPABILITIES.storeConnect),
  ];
  const waReady = !!process.env.META_APP_SECRET && !!process.env.WHATSAPP_VERIFY_TOKEN;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://ecomos-omega.vercel.app";
  const domain = process.env.SUPPORT_INBOUND_DOMAIN;
  const emailReady = !!domain && !!process.env.RESEND_WEBHOOK_SECRET;
  const qs = (extra: Record<string, string>) => new URLSearchParams({ store: storeId, ...(ver ? { ver } : {}), ...extra }).toString();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Atención al cliente"
        title="Bandeja de soporte"
        subtitle={`El agente lee cada correo y WhatsApp, busca el pedido y deja un borrador. Nada se envía sin tu clic. ${pendingDrafts} ${pendingDrafts === 1 ? "borrador espera" : "borradores esperan"} revisión.`}
      />

      <div className="rounded-xl border border-neutral-200 bg-white p-4 text-sm">
        {emailReady ? (
          <p className="text-neutral-700">
            Correo de entrada de esta tienda: <code className="rounded bg-neutral-100 px-1.5 py-0.5">{inboundAddress(storeId, domain!)}</code>. Reenvía a esta dirección el correo de
            soporte de la tienda (por ejemplo, desde Gmail) y los mensajes llegarán aquí.
          </p>
        ) : (
          <p className="text-amber-800">
            El correo de entrada aún no está configurado (falta el dominio de recepción y el webhook de Resend). Mientras tanto puedes probar el agente con un correo simulado abajo.
          </p>
        )}
      </div>

      <details className="rounded-xl border border-neutral-200 bg-white p-4 text-sm" open={!waChannel && canConnect}>
        <summary className="cursor-pointer font-medium text-neutral-900">
          WhatsApp {waChannel ? `· conectado ${waChannel.displayPhone ?? ""}${waChannel.verifiedName ? ` (${waChannel.verifiedName})` : ""}` : "· sin conectar"}
        </summary>
        <div className="mt-3 space-y-3 text-neutral-700">
          {!waReady && (
            <p className="text-amber-800">Falta configurar en Vercel <code>WHATSAPP_VERIFY_TOKEN</code> (y <code>META_APP_SECRET</code>): sin eso Meta no puede entregar mensajes a EcomOS.</p>
          )}
          <ol className="list-decimal space-y-1 pl-5 text-xs text-neutral-600">
            <li>En developers.facebook.com, en la app de Meta de EcomOS, agrega el producto WhatsApp y vincula tu número de WhatsApp Business.</li>
            <li>
              En WhatsApp → Configuration, pon el webhook <code>{appUrl}/api/support/inbound/whatsapp</code> con el mismo verify token de Vercel y suscríbete al campo <b>messages</b>.
            </li>
            <li>Crea un token permanente (usuario del sistema en Business Settings, permiso whatsapp_business_messaging) y pégalo abajo con el Phone number ID.</li>
          </ol>
          <p className="text-xs text-neutral-500">Por regla de Meta, solo se puede responder con texto libre dentro de las 24 h del último mensaje del cliente.</p>
          {canConnect ? <WhatsAppConnect storeId={storeId} connected={!!waChannel} /> : <p className="text-xs text-neutral-500">Necesitas permiso de conectar la tienda para esto.</p>}
        </div>
      </details>

      <div className="flex gap-2 text-sm">
        {[
          ["", "Abiertos"],
          ["cerrados", "Cerrados"],
          ["todos", "Todos"],
        ].map(([v, label]) => (
          <Link
            key={v}
            href={`/dashboard/soporte?${new URLSearchParams({ store: storeId, ...(v ? { ver: v } : {}) })}`}
            className={`rounded-full px-3 py-1 ${(ver ?? "") === v ? "bg-neutral-900 text-white" : "border border-neutral-200 text-neutral-700"}`}
          >
            {label}
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <div className="space-y-2">
          {tickets.length === 0 && <p className="rounded-xl border border-neutral-200 bg-white p-4 text-sm text-neutral-600">No hay conversaciones aquí todavía.</p>}
          {tickets.map((t) => (
            <Link
              key={t.id}
              href={`/dashboard/soporte?${qs({ ticket: t.id })}`}
              className={`block rounded-xl border bg-white p-3 ${t.id === selected?.id ? "border-violet-400" : "border-neutral-200"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-medium text-neutral-900">{t.customerName ?? t.customerEmail ?? (t.customerPhone ? `+${t.customerPhone}` : "Cliente")}</p>
                <span className="whitespace-nowrap text-xs text-neutral-500">{fmt(t.updatedAt)}</span>
              </div>
              <p className="truncate text-sm text-neutral-600">{t.subject}</p>
              <div className="mt-1 flex flex-wrap gap-1 text-xs">
                <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-600">{INTENT_LABEL[t.intent ?? "other"] ?? "Otro"}</span>
                {t.needsHuman && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">Decide una persona</span>}
                {t._count.messages > 0 && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-violet-700">Borrador listo</span>}
                {t.channel === "test" && <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-500">Prueba</span>}
                {t.channel === "whatsapp" && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">WhatsApp</span>}
              </div>
            </Link>
          ))}

          <details className="rounded-xl border border-neutral-200 bg-white p-3" open={tickets.length === 0}>
            <summary className="cursor-pointer text-sm font-medium text-neutral-900">Probar el agente con un correo simulado</summary>
            <div className="mt-3">
              {canDecide ? <TestMessageForm storeId={storeId} /> : <p className="text-sm text-neutral-600">Necesitas permiso de aprobar para hacer pruebas.</p>}
            </div>
          </details>
        </div>

        {selected ? (
          <div className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-lg font-medium text-neutral-900">{selected.subject}</p>
                <p className="text-sm text-neutral-600">
                  {selected.customerName ? `${selected.customerName} · ` : ""}
                  {selected.customerEmail ?? (selected.customerPhone ? `WhatsApp +${selected.customerPhone}` : "")}
                  {selected.order ? ` · Pedido ${selected.order.name}` : ""}
                  {` · ${STATUS_LABEL[selected.status] ?? selected.status}`}
                </p>
              </div>
              {canDecide && selected.status !== "closed" && <CloseTicketButton ticketId={selected.id} />}
            </div>

            {selected.needsHuman && (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                Este caso toca dinero o es una queja: el agente no decide. Hay un caso en <Link href="/dashboard/approvals" className="underline">Aprobaciones</Link>; resuelve allí y responde
                desde aquí.
              </p>
            )}

            {selected.messages.map((m) =>
              m.status === "draft" ? (
                <DraftEditor key={m.id} messageId={m.id} initialBody={m.body} isTest={selected.channel === "test"} canDecide={canDecide} />
              ) : (
                <div key={m.id} className={`rounded-lg p-3 text-sm ${m.direction === "inbound" ? "bg-neutral-50" : "ml-8 bg-lime-50"}`}>
                  <p className="mb-1 text-xs text-neutral-500">
                    {m.direction === "inbound" ? "Cliente" : selected.channel === "test" ? "Enviado (prueba, no salió)" : "Enviado"} · {fmt(m.sentAt ?? m.createdAt)}
                  </p>
                  <p className="whitespace-pre-wrap text-neutral-900">{m.body}</p>
                </div>
              ),
            )}
          </div>
        ) : (
          <EmptyState title="Sin conversaciones">Cuando un cliente escriba, verás aquí su mensaje y el borrador del agente.</EmptyState>
        )}
      </div>
    </div>
  );
}
