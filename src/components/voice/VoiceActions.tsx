"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";

async function postJson(url: string, payload: Record<string, unknown>) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "");
  return data;
}

export function AnalyzeButton({ storeId }: { storeId: string }) {
  const router = useRouter();
  const t = useT();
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
            setError((e instanceof Error && e.message) || t("voice.analyzeFail"));
          } finally {
            setBusy(false);
          }
        }}
        className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
      >
        {busy ? t("voice.analyzing") : t("voice.analyze")}
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function ReviewImport({ storeId }: { storeId: string }) {
  const router = useRouter();
  const t = useT();
  const [source, setSource] = useState("judgeme");
  const [csv, setCsv] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <div className="space-y-2">
      <p className="text-xs text-neutral-500">
        {t("voice.help")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select value={source} onChange={(e) => setSource(e.target.value)} className="rounded-md border border-neutral-200 bg-white p-2 text-sm">
          <option value="judgeme">Judge.me</option>
          <option value="loox">Loox</option>
          <option value="stamped">Stamped</option>
          <option value="shopify">Shopify Product Reviews</option>
          <option value="csv">{t("voice.otherCsv")}</option>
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
            setMsg({ ok: true, text: t("voice.imported", { imported: Number(d.imported), duplicates: Number(d.duplicates), skipped: Number(d.skipped) }) });
            setCsv("");
            router.refresh();
          } catch (e) {
            setMsg({ ok: false, text: (e instanceof Error && e.message) || t("voice.importFail") });
          } finally {
            setBusy(false);
          }
        }}
        className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
      >
        {busy ? t("voice.importing") : t("voice.importButton")}
      </button>
      {msg && <p className={`text-sm ${msg.ok ? "text-lime-800" : "text-red-600"}`}>{msg.text}</p>}
    </div>
  );
}
