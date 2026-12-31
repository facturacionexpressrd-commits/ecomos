"use client";

// Cash Flow Agent: saldo en el banco y gastos fijos del mes, escritos a mano.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";

export function CashForm({ storeId, balance, monthlyFixed }: { storeId: string; balance: number | null; monthlyFixed: number | null }) {
  const router = useRouter();
  const t = useT();
  const [form, setForm] = useState({ balance: balance === null ? "" : String(balance), monthlyFixed: monthlyFixed === null ? "" : String(monthlyFixed) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mt-4 flex flex-wrap items-end gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const res = await fetch("/api/finance/cash", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ storeId, ...form }) });
          if (!res.ok) {
            const data = (await res.json().catch(() => ({}))) as { error?: string };
            setError(data.error ?? t("cash.fail"));
            return;
          }
          router.refresh();
        } catch {
          setError(t("cash.fail"));
        } finally {
          setBusy(false);
        }
      }}
    >
      {(["balance", "monthlyFixed"] as const).map((k) => (
        <label key={k} className="flex flex-col gap-1 text-xs text-neutral-600">
          {t(`cash.${k}`)}
          <input
            type="number"
            step="0.01"
            min={k === "monthlyFixed" ? 0 : undefined}
            required
            value={form[k]}
            onChange={(e) => setForm({ ...form, [k]: e.target.value })}
            className="w-36 rounded-lg border border-neutral-200 px-3 py-1.5 text-right font-mono text-sm text-neutral-900"
          />
        </label>
      ))}
      <button type="submit" disabled={busy} className="rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-lime-300 disabled:opacity-40">
        {busy ? t("common.saving") : t("common.save")}
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </form>
  );
}
