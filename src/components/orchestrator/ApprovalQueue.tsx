"use client";

// Cola de decisiones reales: lee ApprovalAction pendientes (los trae el servidor) y decide vía
// POST /api/approvals/decide, que vuelve a comprobar approvals:decide y ejecuta la acción si
// tiene ejecutor (presupuesto o lanzamiento en Meta). Por eso no hay "aprobar todo" y cada
// aprobación pide confirmar con un segundo clic.

import { useState } from "react";
import Link from "next/link";
import { Check, X, Loader2 } from "lucide-react";
import { useT } from "@/lib/i18n/client";

export type PendingApproval = {
  id: string;
  title: string;
  description: string;
  priority: string;
  actionType: string;
  /** El servidor ya sabe si esta acción se ejecuta al aprobar (EXECUTORS). */
  executes: boolean;
};

type RowState =
  | { kind: "idle" }
  | { kind: "confirm" }
  | { kind: "busy" }
  | { kind: "done"; message: string; ok: boolean };

const PRIORITY_TONE: Record<string, string> = {
  critical: "bg-red-50 text-red-700",
  high: "bg-amber-50 text-amber-700",
  medium: "bg-sky-50 text-sky-700",
  low: "bg-neutral-100 text-neutral-600",
};

const PRIORITIES = ["critical", "high", "medium", "low"] as const;

export function ApprovalQueue({
  title,
  storeId,
  items,
  canDecide,
  emptyText,
}: {
  title: string;
  storeId: string;
  items: PendingApproval[];
  canDecide: boolean;
  emptyText?: string;
}) {
  const t = useT();
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const stateOf = (id: string): RowState => rows[id] ?? { kind: "idle" };
  const set = (id: string, s: RowState) => setRows((prev) => ({ ...prev, [id]: s }));

  async function decide(item: PendingApproval, decision: "approved" | "rejected") {
    set(item.id, { kind: "busy" });
    try {
      const res = await fetch("/api/approvals/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, approvalId: item.id, decision }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; executed?: boolean };
      if (!res.ok) {
        set(item.id, { kind: "done", ok: false, message: body.error ?? `Error ${res.status}` });
        return;
      }
      const message =
        decision === "rejected"
          ? t("queue.rejected")
          : body.executed
            ? t("queue.executed")
            : t("queue.recorded");
      set(item.id, { kind: "done", ok: true, message });
    } catch {
      set(item.id, { kind: "done", ok: false, message: t("queue.offline") });
    }
  }

  const waiting = items.filter((i) => stateOf(i.id).kind !== "done").length;

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white">
      <header className="flex items-center justify-between gap-3 border-b border-neutral-100 px-5 py-3">
        <div className="flex items-center gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{title}</p>
          <span className="whitespace-nowrap rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-semibold text-pink-700">
            {t("queue.waiting", { count: waiting })}
          </span>
        </div>
        <Link href={`/dashboard/approvals?store=${storeId}`} className="text-[11px] font-medium text-neutral-500 hover:text-neutral-900">
          {t("queue.seeAll")}
        </Link>
      </header>

      {items.length === 0 ? (
        <p className="px-5 py-8 text-center text-xs text-neutral-400">{emptyText ?? t("queue.empty")}</p>
      ) : (
        <ul className="divide-y divide-neutral-100">
          {items.map((item) => {
            const s = stateOf(item.id);
            return (
              <li key={item.id} className="flex items-start gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-neutral-900">{item.title}</p>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${PRIORITY_TONE[item.priority] ?? PRIORITY_TONE.low}`}>
                      {PRIORITIES.includes(item.priority as (typeof PRIORITIES)[number]) ? t(`queue.priority.${item.priority as (typeof PRIORITIES)[number]}`) : item.priority}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-neutral-500">{item.description}</p>
                  {item.executes && s.kind !== "done" && (
                    <p className="mt-1 text-[11px] font-medium text-amber-700">{t("queue.applies")}</p>
                  )}
                  {s.kind === "done" && (
                    <p className={`mt-1 text-[11px] font-medium ${s.ok ? "text-emerald-700" : "text-red-600"}`}>{s.message}</p>
                  )}
                </div>

                {s.kind !== "done" && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    {s.kind === "busy" ? (
                      <Loader2 size={14} className="animate-spin text-neutral-400" />
                    ) : s.kind === "confirm" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => decide(item, "approved")}
                          className="rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-semibold text-lime-300 hover:bg-neutral-800"
                        >
                          {t("queue.confirm")}
                        </button>
                        <button
                          type="button"
                          onClick={() => set(item.id, { kind: "idle" })}
                          className="rounded-full px-2 py-1 text-[11px] text-neutral-500 hover:bg-neutral-100"
                        >
                          {t("queue.cancel")}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={!canDecide}
                          onClick={() => set(item.id, { kind: "confirm" })}
                          className="flex items-center gap-1 rounded-full bg-lime-300 px-3 py-1 text-[11px] font-semibold text-neutral-950 hover:bg-lime-400 disabled:opacity-40"
                        >
                          <Check size={11} strokeWidth={2.5} /> {t("queue.approve")}
                        </button>
                        <button
                          type="button"
                          disabled={!canDecide}
                          onClick={() => decide(item, "rejected")}
                          aria-label={t("queue.reject")}
                          className="rounded-full border border-neutral-200 p-1 text-neutral-500 hover:bg-neutral-50 disabled:opacity-40"
                        >
                          <X size={12} />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!canDecide && items.length > 0 && (
        <p className="border-t border-neutral-100 px-5 py-2.5 text-[11px] text-neutral-400">
          {t("queue.readOnly")}
        </p>
      )}
    </section>
  );
}
