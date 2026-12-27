"use client";

import { dayKey } from "@/lib/day";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";

const CHANNELS = [
  ["tiktok", "TikTok"],
  ["google", "Google Ads"],
  ["otro", "Otro"], // la etiqueta visible de "otro" se traduce al pintar
] as const;

async function post(method: "POST" | "DELETE", payload: Record<string, unknown>) {
  const res = await fetch("/api/ad-spend", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = (await res.json().catch(() => ({}))) as { error?: string; saved?: number; bad?: number[] };
  if (!res.ok) throw new Error(data.error ?? "");
  return data;
}

export function SpendForms({ storeId }: { storeId: string }) {
  const router = useRouter();
  const t = useT();
  const [channel, setChannel] = useState<string>("tiktok");
  const [date, setDate] = useState(() => dayKey(new Date(Date.now() - 86_400_000)));
  const [spend, setSpend] = useState("");
  const [conversions, setConversions] = useState("");
  const [revenue, setRevenue] = useState("");
  const [csv, setCsv] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(payload: Record<string, unknown>) {
    setBusy(true);
    setMsg(null);
    try {
      const d = await post("POST", { storeId, channel, ...payload });
      setMsg({ ok: true, text: `${t(d.saved === 1 ? "channels.savedOne" : "channels.savedMany", { count: d.saved ?? 0 })}${d.bad?.length ? ` · ${t("channels.badLines", { lines: d.bad.join(", ") })}` : ""}` });
      setSpend("");
      setCsv("");
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, text: (e instanceof Error && e.message) || t("channels.saveError") });
    } finally {
      setBusy(false);
    }
  }

  const input = "rounded-md border border-neutral-200 bg-white p-2 text-sm";
  return (
    <div className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4">
      <div className="flex flex-wrap gap-2">
        {CHANNELS.map(([v, label]) => (
          <button key={v} type="button" onClick={() => setChannel(v)} className={`rounded-full px-3 py-1 text-sm ${channel === v ? "bg-neutral-900 text-white" : "border border-neutral-200 text-neutral-700"}`}>
            {v === "otro" ? t("channels.other") : label}
          </button>
        ))}
      </div>

      <form
        className="grid gap-2 sm:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault();
          run({ date, spend, conversions, revenue });
        }}
      >
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input} />
        <input value={spend} onChange={(e) => setSpend(e.target.value)} placeholder={t("channels.spend")} inputMode="decimal" className={input} required />
        <input value={conversions} onChange={(e) => setConversions(e.target.value)} placeholder={t("channels.convOptional")} inputMode="numeric" className={input} />
        <input value={revenue} onChange={(e) => setRevenue(e.target.value)} placeholder={t("channels.revOptional")} inputMode="decimal" className={input} />
        <button disabled={busy} className="rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
          {t("channels.saveDay")}
        </button>
      </form>

      <details>
        <summary className="cursor-pointer text-sm text-neutral-700">{t("channels.csvSummary")}</summary>
        <p className="mt-2 text-xs text-neutral-500">
          <code>fecha,gasto,compras,ventas</code> · {t("channels.csvHelp")}
        </p>
        <textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={6} placeholder={"2026-12-15,42.50,3,129.90\n2026-12-16,38.00,2,86.00"} className={`mt-2 w-full font-mono ${input}`} />
        <button type="button" disabled={busy || !csv.trim()} onClick={() => run({ csv })} className="mt-2 rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
          {t("channels.import")}
        </button>
      </details>

      {msg && <p className={`text-sm ${msg.ok ? "text-lime-800" : "text-red-600"}`}>{msg.text}</p>}
    </div>
  );
}

export function DeleteSpendButton({ storeId, id }: { storeId: string; id: string }) {
  const router = useRouter();
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (!confirm) return setConfirm(true);
        await post("DELETE", { storeId, id }).catch(() => null);
        router.refresh();
      }}
      className="text-xs text-neutral-500 hover:text-red-600"
    >
      {confirm ? t("channels.deleteConfirm") : t("channels.delete")}
    </button>
  );
}
