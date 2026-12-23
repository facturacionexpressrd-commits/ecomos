"use client";

// Editor masivo de costos: una fila por variante, con margen en vivo. "Aplicar a todas" copia un
// costo a todas las variantes de un producto (tallas y colores suelen costar lo mismo).
// Guarda solo las filas cambiadas, en un envío, por /api/variants/cost/bulk.

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { useLocale, useT } from "@/lib/i18n/client";

export type CostRow = {
  variantId: string;
  productId: string;
  productTitle: string;
  variantTitle: string;
  sku: string | null;
  price: number;
  cost: number | null;
};

const toInput = (n: number | null) => (n === null ? "" : String(n));

export function BulkCostEditor({
  storeId,
  rows,
  currency,
  canEdit,
}: {
  storeId: string;
  rows: CostRow[];
  currency: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const t = useT();
  const locale = useLocale() === "en" ? "en-US" : "es-DO";
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.variantId, toInput(r.cost)]))
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [, startTransition] = useTransition();

  const fmt = (n: number) =>
    new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 2 }).format(n);

  const changed = useMemo(
    () => rows.filter((r) => (values[r.variantId] ?? "").trim() !== toInput(r.cost)),
    [rows, values]
  );

  const groups = useMemo(() => {
    const map = new Map<string, CostRow[]>();
    for (const r of rows) map.set(r.productId, [...(map.get(r.productId) ?? []), r]);
    return Array.from(map.values());
  }, [rows]);

  function applyToProduct(productId: string, value: string) {
    setValues((prev) => {
      const next = { ...prev };
      for (const r of rows) if (r.productId === productId) next[r.variantId] = value;
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/variants/cost/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          items: changed.map((r) => ({ variantId: r.variantId, cost: (values[r.variantId] ?? "").trim() || null })),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { saved?: number; error?: string };
      if (!res.ok) {
        setMessage({ ok: false, text: body.error ?? `Error ${res.status}` });
        return;
      }
      setMessage({ ok: true, text: t("costs.saved", { count: body.saved ?? 0 }) });
      startTransition(() => router.refresh());
    } catch {
      setMessage({ ok: false, text: t("costs.offline") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white">
      <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-t-2xl border-b border-neutral-100 bg-white px-5 py-3">
        <p className="text-xs text-neutral-500">
          {changed.length === 0 ? t("costs.noChanges") : t("costs.unsaved", { count: changed.length })}
          {message && <span className={`ml-3 font-medium ${message.ok ? "text-emerald-700" : "text-red-600"}`}>{message.text}</span>}
        </p>
        <button
          type="button"
          onClick={save}
          disabled={!canEdit || busy || changed.length === 0}
          className="flex items-center gap-1.5 rounded-full bg-lime-300 px-4 py-1.5 text-xs font-semibold text-neutral-950 hover:bg-lime-400 disabled:opacity-40"
        >
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
          {t("costs.save")}
        </button>
      </header>

      <div className="divide-y divide-neutral-100">
        {groups.map((group) => {
          const first = group[0];
          return (
            <div key={first.productId} className="px-5 py-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-neutral-900">{first.productTitle}</p>
                {group.length > 1 && canEdit && (
                  <label className="flex items-center gap-2 text-[11px] text-neutral-500">
                    {t("costs.sameCost", { count: group.length })}
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder="0.00"
                      onChange={(e) => applyToProduct(first.productId, e.target.value)}
                      className="w-24 rounded-md border border-neutral-200 px-2 py-1 text-right font-mono text-xs text-neutral-900"
                    />
                  </label>
                )}
              </div>
              <table className="w-full text-xs">
                <tbody>
                  {group.map((r) => {
                    const raw = (values[r.variantId] ?? "").trim();
                    const cost = raw === "" ? null : Number(raw);
                    const margin = cost !== null && Number.isFinite(cost) && r.price > 0 ? ((r.price - cost) / r.price) * 100 : null;
                    return (
                      <tr key={r.variantId}>
                        <td className="py-1 pr-3 text-neutral-700">
                          {r.variantTitle}
                          {r.sku && <span className="ml-2 font-mono text-[10px] text-neutral-400">{r.sku}</span>}
                        </td>
                        <td className="w-24 py-1 pr-3 text-right font-mono text-neutral-500">{fmt(r.price)}</td>
                        <td className="w-28 py-1 pr-3 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={values[r.variantId] ?? ""}
                            disabled={!canEdit}
                            placeholder={t("costs.placeholder")}
                            aria-label={t("costs.aria", { name: `${r.productTitle} ${r.variantTitle}` })}
                            onChange={(e) => setValues((prev) => ({ ...prev, [r.variantId]: e.target.value }))}
                            className="w-24 rounded-md border border-neutral-200 px-2 py-1 text-right font-mono text-xs text-neutral-900 disabled:opacity-50"
                          />
                        </td>
                        <td
                          className={`w-16 py-1 text-right font-mono ${
                            margin === null ? "text-neutral-300" : margin < 0 ? "text-red-600" : "text-neutral-700"
                          }`}
                        >
                          {margin === null ? "—" : `${Math.round(margin)}%`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </section>
  );
}
