"use client";

import { useState } from "react";
import type React from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { mailtoLink } from "@/lib/support/contact";

// Borrador del agente: se puede editar, enviar (dos clics) o descartar. Nada sale sin este clic.
export function DraftEditor({
  messageId,
  initialBody,
  isTest,
  canDecide,
  replyTo,
  canSend = true,
}: {
  messageId: string;
  initialBody: string;
  isTest: boolean;
  canDecide: boolean;
  /** Correo y asunto para responder desde el correo propio; null en WhatsApp y pruebas. */
  replyTo?: { email: string; subject: string } | null;
  /** false: EcomOS aún no puede escribir a clientes (falta el dominio de correo). */
  canSend?: boolean;
}) {
  const router = useRouter();
  const t = useT();
  const [body, setBody] = useState(initialBody);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call(path: string, payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? t("support.fail"));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("support.fail"));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-3">
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-violet-700">{t("support.draftLabel")}</p>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        disabled={!canDecide || busy}
        rows={8}
        className="w-full rounded-md border border-neutral-200 bg-white p-2 text-sm text-neutral-900"
      />
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {!canSend && <p className="mt-2 text-xs text-amber-800">{t("contact.cantSend")}</p>}
      {canDecide ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {confirming ? (
            <>
              <button
                disabled={busy || !body.trim()}
                onClick={() => call("/api/support/messages/send", { messageId, body })}
                className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy ? t("support.sending") : isTest ? t("support.confirmTest") : t("support.confirmSend")}
              </button>
              <button disabled={busy} onClick={() => setConfirming(false)} className="text-sm text-neutral-600">
                {t("support.cancel")}
              </button>
            </>
          ) : (
            <>
              {canSend && (
                <button
                  disabled={busy || !body.trim()}
                  onClick={() => setConfirming(true)}
                  className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                >
                  {t("support.send")}
                </button>
              )}
              {replyTo && (
                <>
                  <a href={mailtoLink(replyTo.email, replyTo.subject, body)} className={`rounded-md px-3 py-1.5 text-sm font-medium ${canSend ? "border border-neutral-200 text-neutral-700" : "bg-violet-700 text-white"}`}>
                    {t("contact.replyOwn")}
                  </a>
                  <button
                    disabled={busy || !body.trim()}
                    onClick={() => call("/api/support/messages/mark-sent", { messageId, body })}
                    className="rounded-md border border-neutral-200 px-3 py-1.5 text-sm text-neutral-700 disabled:opacity-50"
                  >
                    {t("contact.markSent")}
                  </button>
                </>
              )}
              <button disabled={busy} onClick={() => call("/api/support/messages/discard", { messageId })} className="rounded-md border border-neutral-200 px-3 py-1.5 text-sm text-neutral-700">
                {t("support.discard")}
              </button>
            </>
          )}
        </div>
      ) : (
        <p className="mt-2 text-xs text-neutral-500">{t("support.needSend")}</p>
      )}
    </div>
  );
}

export function CloseTicketButton({ ticketId }: { ticketId: string }) {
  const router = useRouter();
  const t = useT();
  const [busy, setBusy] = useState(false);
  return (
    <button
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/support/tickets/close", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticketId }) });
        setBusy(false);
        router.refresh();
      }}
      className="rounded-md border border-neutral-200 px-3 py-1.5 text-sm text-neutral-700 disabled:opacity-50"
    >
      {t("support.close")}
    </button>
  );
}

// Formulario para simular un correo de cliente y ver qué borrador escribe el agente.
export function TestMessageForm({ storeId }: { storeId: string }) {
  const router = useRouter();
  const t = useT();
  const [fromEmail, setFromEmail] = useState(() => t("support.sampleEmail"));
  const [subject, setSubject] = useState(() => t("support.sampleSubject"));
  const [body, setBody] = useState(() => t("support.sampleBody"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const res = await fetch("/api/support/test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ storeId, fromEmail, subject, body }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string; ticketId?: string };
        setBusy(false);
        if (!res.ok) return setError(data.error ?? t("support.testFail"));
        router.push(`/dashboard/soporte?store=${storeId}&ticket=${data.ticketId}`);
        router.refresh();
      }}
    >
      <input value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} placeholder={t("support.fromPh")} className="w-full rounded-md border border-neutral-200 bg-white p-2 text-sm" />
      <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={t("support.subjectPh")} className="w-full rounded-md border border-neutral-200 bg-white p-2 text-sm" />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} className="w-full rounded-md border border-neutral-200 bg-white p-2 text-sm" />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button disabled={busy} className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
        {busy ? t("support.drafting") : t("support.simulate")}
      </button>
    </form>
  );
}

// Conecta el número de WhatsApp Business. El token se envía una vez al servidor, que lo verifica
// con Meta y lo guarda cifrado; nunca vuelve al navegador.
export function WhatsAppConnect({ storeId, connected }: { storeId: string; connected: boolean }) {
  const router = useRouter();
  const t = useT();
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function call(method: "POST" | "DELETE", payload: Record<string, unknown>) {
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/support/whatsapp", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = (await res.json().catch(() => ({}))) as { error?: string; displayPhone?: string };
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: data.error ?? t("support.fail") });
    setMsg({ ok: true, text: method === "POST" ? `${t("support.connectedMsg")} ${data.displayPhone ?? ""}` : t("support.disconnectedMsg") });
    setAccessToken("");
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-3">
        {/* Sin type="password" ni nombres de login: así el gestor de contraseñas del navegador no
            rellena aquí el correo y la contraseña del usuario. El token se oculta con CSS. */}
        <input
          value={phoneNumberId}
          onChange={(e) => setPhoneNumberId(e.target.value.replace(/\D/g, ""))}
          name="wa-phone-number-id"
          placeholder="Phone number ID"
          inputMode="numeric"
          autoComplete="off"
          data-1p-ignore
          data-lpignore="true"
          data-form-type="other"
          className="rounded-md border border-neutral-200 bg-white p-2 text-sm"
        />
        <input
          value={accessToken}
          onChange={(e) => setAccessToken(e.target.value)}
          name="wa-access-token"
          type="text"
          autoComplete="off"
          spellCheck={false}
          data-1p-ignore
          data-lpignore="true"
          data-form-type="other"
          placeholder={t("support.tokenPh")}
          style={{ WebkitTextSecurity: "disc" } as React.CSSProperties}
          className="rounded-md border border-neutral-200 bg-white p-2 text-sm"
        />
        <button disabled={busy || !phoneNumberId || !accessToken} onClick={() => call("POST", { storeId, phoneNumberId, accessToken })} className="rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
          {busy ? t("support.verifying") : connected ? t("support.replace") : t("support.connect")}
        </button>
      </div>
      {connected && (
        <button disabled={busy} onClick={() => call("DELETE", { storeId })} className="text-xs text-neutral-500 hover:text-red-600">
          {t("support.disconnect")}
        </button>
      )}
      {msg && <p className={`text-sm ${msg.ok ? "text-lime-800" : "text-red-600"}`}>{msg.text}</p>}
    </div>
  );
}
