"use client";

// Envía una idea a la cola de aprobación (/api/creative/submit) y recarga para que aparezca en la cola.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { Send, Loader2 } from "lucide-react";

export function SubmitIdeaButton({ storeId, ideaId, disabled }: { storeId: string; ideaId: string; disabled?: boolean }) {
  const router = useRouter();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/creative/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, ideaId }),
      });
      if (!res.ok && res.status !== 409) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? `Error ${res.status}`);
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      setError(t("gen.submitOffline"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={submit}
        disabled={disabled || busy}
        className="flex items-center gap-1 rounded-full bg-lime-300 px-3 py-1 text-[11px] font-semibold text-neutral-950 hover:bg-lime-400 disabled:opacity-40"
      >
        {busy ? <Loader2 size={11} className="animate-spin" /> : <Send size={11} />}
        {t("gen.submit")}
      </button>
      {error && <span className="text-[10px] text-red-600">{error}</span>}
    </div>
  );
}
