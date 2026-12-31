"use client";

// Pide a un agente que trabaje (POST) y recarga la página para mostrar lo que guardó.

import { useState } from "react";
import { useRouter } from "next/navigation";

export function RunAgentButton({ url, payload, label, busyLabel, failText }: { url: string; payload: Record<string, string>; label: string; busyLabel: string; failText: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
            if (!res.ok) {
              const data = (await res.json().catch(() => ({}))) as { error?: string };
              throw new Error(data.error ?? failText);
            }
            router.refresh();
          } catch (err) {
            // Un TypeError es la red caída: su texto viene del navegador y no ayuda.
            setError(err instanceof Error && !(err instanceof TypeError) ? err.message : failText);
          } finally {
            setBusy(false);
          }
        }}
        className="shrink-0 rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
      >
        {busy ? busyLabel : label}
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
