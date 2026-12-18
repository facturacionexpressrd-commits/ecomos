"use client";

// Spend Guard: el límite diario de pauta de la tienda. Vacío = sin límite.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Loader2 } from "lucide-react";

export function SpendCapForm({ storeId, cap, canEdit }: { storeId: string; cap: number | null; canEdit: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(cap === null ? "" : String(cap));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [, startTransition] = useTransition();
  const changed = value.trim() !== (cap === null ? "" : String(cap));

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/stores/spend-cap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, cap: value.trim() }),
      });
      const body = (await res.json().catch(() => ({}))) as { cap?: number | null; error?: string };
      if (!res.ok) {
        setMessage({ ok: false, text: body.error ?? `Error ${res.status}` });
        return;
      }
      setMessage({ ok: true, text: body.cap === null ? "Límite quitado." : "Límite guardado." });
      startTransition(() => router.refresh());
    } catch {
      setMessage({ ok: false, text: "Sin conexión." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5">
      <div className="flex items-center gap-2">
        <ShieldCheck size={14} className="text-neutral-500" />
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Spend Guard · límite diario de pauta</p>
      </div>
      <p className="mt-1 text-xs text-neutral-500">
        Si Meta gasta más que esto en un día, te avisa. Si tus presupuestos activos suman más, propone bajarlos y tú
        apruebas. Nunca pausa nada solo. Usa la moneda de tu cuenta de Meta.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="number"
          min={0}
          step="1"
          value={value}
          disabled={!canEdit}
          placeholder="Sin límite"
          aria-label="Límite diario de pauta"
          onChange={(e) => setValue(e.target.value)}
          className="w-36 rounded-lg border border-neutral-200 px-3 py-1.5 text-right font-mono text-sm text-neutral-900 disabled:opacity-50"
        />
        <span className="text-xs text-neutral-500">por día</span>
        <button
          type="button"
          onClick={save}
          disabled={!canEdit || busy || !changed}
          className="flex items-center gap-1 rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-lime-300 hover:bg-neutral-800 disabled:opacity-40"
        >
          {busy && <Loader2 size={12} className="animate-spin" />}
          Guardar
        </button>
        {message && <span className={`text-xs ${message.ok ? "text-emerald-700" : "text-red-600"}`}>{message.text}</span>}
      </div>
      {!canEdit && <p className="mt-2 text-[11px] text-neutral-400">Tu rol no puede cambiar el límite de pauta.</p>}
    </section>
  );
}
