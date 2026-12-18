"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

// Borrador del agente: se puede editar, enviar (dos clics) o descartar. Nada sale sin este clic.
export function DraftEditor({ messageId, initialBody, isTest, canDecide }: { messageId: string; initialBody: string; isTest: boolean; canDecide: boolean }) {
  const router = useRouter();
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
      if (!res.ok) throw new Error(data.error ?? "No se pudo completar");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo completar");
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-3">
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-violet-700">Borrador del agente · sin enviar</p>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        disabled={!canDecide || busy}
        rows={8}
        className="w-full rounded-md border border-neutral-200 bg-white p-2 text-sm text-neutral-900"
      />
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {canDecide ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {confirming ? (
            <>
              <button
                disabled={busy || !body.trim()}
                onClick={() => call("/api/support/messages/send", { messageId, body })}
                className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy ? "Enviando…" : isTest ? "Confirmar (prueba: no se envía)" : "Confirmar envío al cliente"}
              </button>
              <button disabled={busy} onClick={() => setConfirming(false)} className="text-sm text-neutral-600">
                Cancelar
              </button>
            </>
          ) : (
            <>
              <button
                disabled={busy || !body.trim()}
                onClick={() => setConfirming(true)}
                className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
              >
                Enviar
              </button>
              <button disabled={busy} onClick={() => call("/api/support/messages/discard", { messageId })} className="rounded-md border border-neutral-200 px-3 py-1.5 text-sm text-neutral-700">
                Descartar
              </button>
            </>
          )}
        </div>
      ) : (
        <p className="mt-2 text-xs text-neutral-500">Necesitas permiso de aprobar para enviar respuestas.</p>
      )}
    </div>
  );
}

export function CloseTicketButton({ ticketId }: { ticketId: string }) {
  const router = useRouter();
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
      Cerrar conversación
    </button>
  );
}

// Formulario para simular un correo de cliente y ver qué borrador escribe el agente.
export function TestMessageForm({ storeId }: { storeId: string }) {
  const router = useRouter();
  const [fromEmail, setFromEmail] = useState("cliente@ejemplo.com");
  const [subject, setSubject] = useState("¿Dónde está mi pedido?");
  const [body, setBody] = useState("Hola, hice un pedido hace una semana y todavía no me llega. ¿Me pueden decir dónde está?");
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
        if (!res.ok) return setError(data.error ?? "No se pudo crear la prueba");
        router.push(`/dashboard/soporte?store=${storeId}&ticket=${data.ticketId}`);
        router.refresh();
      }}
    >
      <input value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} placeholder="Correo del cliente" className="w-full rounded-md border border-neutral-200 bg-white p-2 text-sm" />
      <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Asunto" className="w-full rounded-md border border-neutral-200 bg-white p-2 text-sm" />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} className="w-full rounded-md border border-neutral-200 bg-white p-2 text-sm" />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button disabled={busy} className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
        {busy ? "El agente está redactando…" : "Simular correo"}
      </button>
    </form>
  );
}
