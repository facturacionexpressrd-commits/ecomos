"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

async function postJson(url: string, payload: Record<string, unknown>) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "No se pudo completar");
  return data;
}

export function AnalyzeButton({ storeId }: { storeId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await postJson("/api/voice/analyze", { storeId });
            router.refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : "No se pudo analizar");
          } finally {
            setBusy(false);
          }
        }}
        className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
      >
        {busy ? "Analizando…" : "Analizar con IA"}
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function ReviewImport({ storeId }: { storeId: string }) {
  const router = useRouter();
  const [source, setSource] = useState("judgeme");
  const [csv, setCsv] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <div className="space-y-2">
      <p className="text-xs text-neutral-500">
        Exporta las reseñas desde tu app (Judge.me: Settings → Import/Export → Export reviews; Loox: Reviews → Export) y abre el CSV o arrástralo aquí. Necesita una columna con el texto (body, review o content); rating, fecha, nombre y handle del producto se usan si vienen. Los correos se ignoran.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select value={source} onChange={(e) => setSource(e.target.value)} className="rounded-md border border-neutral-200 bg-white p-2 text-sm">
          <option value="judgeme">Judge.me</option>
          <option value="loox">Loox</option>
          <option value="stamped">Stamped</option>
          <option value="shopify">Shopify Product Reviews</option>
          <option value="csv">Otro CSV</option>
        </select>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) setCsv(await f.text());
          }}
          className="text-sm"
        />
      </div>
      <textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={5} placeholder={"body,rating,review_date,reviewer_name,product_handle\n\"Me encantó, llegó rápido\",5,2026-12-01,Ana,gorra-negra"} className="w-full rounded-md border border-neutral-200 bg-white p-2 font-mono text-xs" />
      <button
        disabled={busy || !csv.trim()}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            const d = await postJson("/api/voice/reviews", { storeId, csv, source });
            setMsg({ ok: true, text: `Importadas ${d.imported}. Ya existían ${d.duplicates}. Sin texto: ${d.skipped}.` });
            setCsv("");
            router.refresh();
          } catch (e) {
            setMsg({ ok: false, text: e instanceof Error ? e.message : "No se pudo importar" });
          } finally {
            setBusy(false);
          }
        }}
        className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
      >
        {busy ? "Importando…" : "Importar reseñas"}
      </button>
      {msg && <p className={`text-sm ${msg.ok ? "text-lime-800" : "text-red-600"}`}>{msg.text}</p>}
    </div>
  );
}
