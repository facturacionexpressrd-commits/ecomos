"use client";

// Cola de aprobación "luz verde": cada propuesta de un agente espera tu firma antes de salir.
// Estado local por ahora; se conectará a /api/approvals cuando los agentes escriban propuestas
// reales en la tabla de aprobaciones.

import { useState } from "react";
import { Check, Undo2 } from "lucide-react";

export type QueueItem = {
  id: string;
  title: string;
  meta: string;
  tone?: "amber" | "sky" | "pink" | "lime" | "violet";
};

const THUMB: Record<NonNullable<QueueItem["tone"]>, string> = {
  amber: "bg-amber-100",
  sky: "bg-sky-100",
  pink: "bg-pink-100",
  lime: "bg-lime-100",
  violet: "bg-violet-100",
};

export function GreenLightQueue({
  title,
  items,
  approveLabel = "Luz verde",
  approveAllLabel = "Luz verde a todo",
  footer,
}: {
  title: string;
  items: QueueItem[];
  approveLabel?: string;
  approveAllLabel?: string;
  footer?: string;
}) {
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const waiting = items.filter((i) => !approved.has(i.id)).length;

  const toggle = (id: string) =>
    setApproved((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white">
      <header className="flex items-center justify-between gap-3 border-b border-neutral-100 px-5 py-3">
        <div className="flex items-center gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
            {title}
          </p>
          <span className="rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-semibold text-pink-700">
            {waiting} esperando
          </span>
        </div>
        <button
          type="button"
          disabled={waiting === 0}
          onClick={() => setApproved(new Set(items.map((i) => i.id)))}
          className="flex items-center gap-1 rounded-full bg-lime-300 px-3 py-1 text-[11px] font-semibold text-neutral-950 transition hover:bg-lime-400 disabled:opacity-40"
        >
          <Check size={12} strokeWidth={2.5} />
          {approveAllLabel}
        </button>
      </header>
      <ul className="divide-y divide-neutral-100">
        {items.map((item) => {
          const ok = approved.has(item.id);
          return (
            <li key={item.id} className="flex items-center gap-3 px-5 py-3">
              <span className={`h-9 w-9 shrink-0 rounded-lg ${THUMB[item.tone ?? "amber"]}`} />
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm font-medium ${ok ? "text-neutral-400 line-through" : "text-neutral-900"}`}>
                  {item.title}
                </p>
                <p className="truncate text-xs text-neutral-500">{item.meta}</p>
              </div>
              <button
                type="button"
                onClick={() => toggle(item.id)}
                className={
                  ok
                    ? "flex shrink-0 items-center gap-1 rounded-full border border-neutral-200 px-3 py-1 text-[11px] font-medium text-neutral-500 hover:bg-neutral-50"
                    : "shrink-0 rounded-full bg-lime-300 px-3 py-1 text-[11px] font-semibold text-neutral-950 hover:bg-lime-400"
                }
              >
                {ok ? (
                  <>
                    <Undo2 size={11} /> Deshacer
                  </>
                ) : (
                  approveLabel
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {footer && (
        <p className="border-t border-neutral-100 px-5 py-2.5 text-[11px] text-neutral-400">{footer}</p>
      )}
    </section>
  );
}
