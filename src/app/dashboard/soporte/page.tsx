import { redirect } from "next/navigation";
import { getT, getLocale } from "@/lib/i18n/server";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { DraftEditor, CloseTicketButton, TestMessageForm, WhatsAppConnect } from "@/components/support/DraftEditor";
import { ContactSettings } from "@/components/support/ContactSettings";
import { canEmailCustomers } from "@/lib/email";
import { publicStoreName } from "@/lib/support/contact";
import { inboundAddress } from "@/lib/support/classify";

// Bandeja de soporte (Customer Service Agent). Los correos de clientes entran por Resend, el agente
// busca el pedido y deja un borrador; una persona lo revisa y lo envía. Reembolsos, devoluciones,
// cancelaciones, cambios de dirección y quejas además abren un caso en Aprobaciones.

const INTENTS = ["where_is_my_order", "refund", "return", "cancel", "address_change", "complaint", "product_question", "other"] as const;
const STATUSES = ["open", "answered", "closed"] as const;
const intentKey = (v: string | null) => `support.intent.${INTENTS.find((x) => x === v) ?? "other"}` as const;

const fmtIn = (locale: string) => (d: Date) => d.toLocaleString(locale, { timeZone: "America/Santo_Domingo", dateStyle: "medium", timeStyle: "short" });

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ store?: string; ticket?: string; ver?: string }> }) {
  const { store: requestedStoreId, ticket: ticketId, ver } = await searchParams;

  const t = await getT();
  const locale = (await getLocale()) === "en" ? "en-US" : "es-DO";
  const fmt = fmtIn(locale);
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
        {t("support.noAccess")}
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

  const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { name: true } });
  const [waChannel, canConnect] = [
    await prisma.whatsAppChannel.findUnique({ where: { storeId }, select: { displayPhone: true, verifiedName: true } }),
    hasCapability(grants, storeId, CAPABILITIES.storeConnect),
  ];
  const waReady = !!process.env.META_APP_SECRET && !!process.env.WHATSAPP_VERIFY_TOKEN;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://ecomos-omega.vercel.app";
  const domain = process.env.SUPPORT_INBOUND_DOMAIN;
  const emailReady = !!domain && !!process.env.RESEND_WEBHOOK_SECRET;
  const byEmail = selected?.channel === "email" || selected?.channel === "web";
  const qs = (extra: Record<string, string>) => new URLSearchParams({ store: storeId, ...(ver ? { ver } : {}), ...extra }).toString();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("support.eyebrow")}
        title={t("support.title")}
        subtitle={t("support.subtitle", { count: pendingDrafts })}
      />

      <div className="rounded-xl border border-neutral-200 bg-white p-4 text-sm">
        {emailReady ? (
          <p className="text-neutral-700">
            {t("support.inboundLabel")} <code className="rounded bg-neutral-100 px-1.5 py-0.5">{inboundAddress(storeId, domain!)}</code>. {t("support.inboundHelp")}
          </p>
        ) : (
          <p className="text-amber-800">
            {t("support.emailMissing")}
          </p>
        )}
      </div>

      <section className="rounded-xl border border-neutral-200 bg-white p-4 text-sm">
        <p className="font-medium text-neutral-900">{t("contact.cardTitle")}</p>
        <p className="mb-3 mt-1 text-xs text-neutral-600">{t("contact.cardBody")}</p>
        <ContactSettings storeId={storeId} url={`${appUrl}/contacto/${storeId}`} name={publicStoreName(store.name)} canEdit={canConnect} />
      </section>

      <details className="rounded-xl border border-neutral-200 bg-white p-4 text-sm">
        <summary className="cursor-pointer font-medium text-neutral-900">
          WhatsApp {waChannel ? `· ${t("support.waConnected")} ${waChannel.displayPhone ?? ""}${waChannel.verifiedName ? ` (${waChannel.verifiedName})` : ""}` : `· ${t("support.waOff")}`}
        </summary>
        <div className="mt-3 space-y-3 text-neutral-700">
          {!waReady && (
            <p className="text-amber-800">{t("support.waMissing")} <code>WHATSAPP_VERIFY_TOKEN</code>, <code>META_APP_SECRET</code></p>
          )}
          <ol className="list-decimal space-y-1 pl-5 text-xs text-neutral-600">
            <li>{t("support.waStep1")}</li>
            <li>
              {t("support.waStep2")} <code>{appUrl}/api/support/inbound/whatsapp</code>
            </li>
            <li>{t("support.waStep3")}</li>
          </ol>
          <p className="text-xs text-neutral-500">{t("support.waRule")}</p>
          {canConnect ? <WhatsAppConnect storeId={storeId} connected={!!waChannel} /> : <p className="text-xs text-neutral-500">{t("support.needConnect")}</p>}
        </div>
      </details>

      <div className="flex gap-2 text-sm">
        {[
          ["", t("support.filter.open")],
          ["cerrados", t("support.filter.closed")],
          ["todos", t("support.filter.all")],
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
          {tickets.length === 0 && <p className="rounded-xl border border-neutral-200 bg-white p-4 text-sm text-neutral-600">{t("support.none")}</p>}
          {tickets.map((tk) => (
            <Link
              key={tk.id}
              href={`/dashboard/soporte?${qs({ ticket: tk.id })}`}
              className={`block rounded-xl border bg-white p-3 ${tk.id === selected?.id ? "border-violet-400" : "border-neutral-200"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-medium text-neutral-900">{tk.customerName ?? tk.customerEmail ?? (tk.customerPhone ? `+${tk.customerPhone}` : t("support.customer"))}</p>
                <span className="whitespace-nowrap text-xs text-neutral-500">{fmt(tk.updatedAt)}</span>
              </div>
              <p className="truncate text-sm text-neutral-600">{tk.subject}</p>
              <div className="mt-1 flex flex-wrap gap-1 text-xs">
                <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-600">{t(intentKey(tk.intent))}</span>
                {tk.needsHuman && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">{t("support.humanDecides")}</span>}
                {tk._count.messages > 0 && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-violet-700">{t("support.draftReady")}</span>}
                {tk.channel === "test" && <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-500">{t("support.test")}</span>}
                {tk.channel === "web" && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-sky-700">{t("contact.badge")}</span>}
                {tk.channel === "whatsapp" && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">WhatsApp</span>}
              </div>
            </Link>
          ))}

          <details className="rounded-xl border border-neutral-200 bg-white p-3" open={tickets.length === 0}>
            <summary className="cursor-pointer text-sm font-medium text-neutral-900">{t("support.tryAgent")}</summary>
            <div className="mt-3">
              {canDecide ? <TestMessageForm storeId={storeId} /> : <p className="text-sm text-neutral-600">{t("support.needApprove")}</p>}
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
                  {selected.order ? ` · ${t("support.order", { name: selected.order.name })}` : ""}
                  {` · ${STATUSES.includes(selected.status as (typeof STATUSES)[number]) ? t(`support.status.${selected.status as (typeof STATUSES)[number]}`) : selected.status}`}
                </p>
              </div>
              {canDecide && selected.status !== "closed" && <CloseTicketButton ticketId={selected.id} />}
            </div>

            {selected.needsHuman && (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                {t("support.moneyCase")} <Link href="/dashboard/approvals" className="underline">{t("support.openApprovals")}</Link>
              </p>
            )}

            {selected.messages.map((m) =>
              m.status === "draft" ? (
                <DraftEditor
                  key={m.id}
                  messageId={m.id}
                  initialBody={m.body}
                  isTest={selected.channel === "test"}
                  canDecide={canDecide}
                  replyTo={byEmail && selected.customerEmail ? { email: selected.customerEmail, subject: selected.subject } : null}
                  canSend={!byEmail || canEmailCustomers()}
                />
              ) : (
                <div key={m.id} className={`rounded-lg p-3 text-sm ${m.direction === "inbound" ? "bg-neutral-50" : "ml-8 bg-lime-50"}`}>
                  <p className="mb-1 text-xs text-neutral-500">
                    {m.direction === "inbound" ? t("support.customer") : selected.channel === "test" ? t("support.sentTest") : t("support.sent")} · {fmt(m.sentAt ?? m.createdAt)}
                  </p>
                  <p className="whitespace-pre-wrap text-neutral-900">{m.body}</p>
                </div>
              ),
            )}
          </div>
        ) : (
          <EmptyState title={t("support.emptyTitle")}>{t("support.emptyBody")}</EmptyState>
        )}
      </div>
    </div>
  );
}
