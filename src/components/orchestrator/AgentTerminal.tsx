import { getT } from "@/lib/i18n/server";

export type AgentRunLine = {
  agent: string;
  tone: "lime" | "amber" | "sky" | "pink" | "red";
  action: string;
  detail?: string;
};

const TONE: Record<AgentRunLine["tone"], string> = {
  lime: "text-lime-300",
  amber: "text-amber-300",
  sky: "text-sky-300",
  pink: "text-pink-300",
  red: "text-red-300",
};

export async function AgentTerminal({ lines }: { lines: AgentRunLine[] }) {
  const t = await getT();
  return (
    <section className="rounded-2xl bg-neutral-950 p-4 font-mono text-[11px] text-neutral-300 shadow-inner">
      <header className="mb-3 flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-neutral-500">
          {t("home.recent")}
        </span>
      </header>
      <ul className="flex flex-col gap-1">
        {lines.length === 0 && <li className="text-neutral-500">{t("home.noActivity")}</li>}
        {lines.map((l, i) => (
          <li key={i} className="flex items-baseline gap-3">
            <span className={`w-32 shrink-0 truncate ${TONE[l.tone]}`}>{l.agent}</span>
            <span className="flex-1 text-neutral-200">
              {l.action}
              {l.detail && <span className="text-neutral-500"> — {l.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
