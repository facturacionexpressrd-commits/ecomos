import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader } from "@/components/dashboard/ui/PageHeader";
import { ApprovalQueue } from "@/components/orchestrator/ApprovalQueue";
import { EXECUTORS } from "@/lib/approval/decide";
import { buildBrief } from "@/lib/brief/build";
import { briefSummary } from "@/lib/brief/summary";
import { CHANNEL_LABEL } from "@/lib/finance/ad-spend";

// Brief de la mañana: la página de una sola hoja que cierra cada día — qué vendió ayer, cuánto
// quedó en 7 días, qué se rompió y qué espera tu firma. El trabajo nocturno manda el mismo resumen
// por notificación y correo (src/lib/jobs/daily.ts).

const TZ = "America/Santo_Domingo";

export default async function BriefPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const { store: requestedStoreId } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const grants = await loadStoreAccessGrants(user.id);
  if (grants.length === 0) redirect("/dashboard");

  const storeId =
    requestedStoreId && grants.some((g) => g.storeId === requestedStoreId) ? requestedStoreId : grants[0].storeId;
  if (!hasCapability(grants, storeId, CAPABILITIES.storeRead)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
        No tienes acceso a esta tienda.
      </div>
    );
  }
  const canDecide = hasCapability(grants, storeId, CAPABILITIES.approvalsDecide);

  const now = new Date();
  const brief = await buildBrief(storeId, now);
  const fmt = (n: number) =>
    new Intl.NumberFormat("es-DO", { style: "currency", currency: brief.currency, maximumFractionDigits: 0 }).format(n);
  const summary = briefSummary(brief, fmt);
  const dayLabel = new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(
    new Date(`${brief.day}T12:00:00Z`)
  );
  const generatedAt = new Intl.DateTimeFormat("es-DO", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
  const q = `?store=${storeId}`;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHeader
        eyebrow={`Brief de la mañana · ${brief.storeName}`}
        title={summary.title.replace(`Brief de ${brief.storeName}: `, "")}
        subtitle={`Cubre el ${dayLabel} (UTC). Generado a las ${generatedAt}, hora de RD.`}
      />

      <section className="rounded-2xl bg-lime-300 p-5 text-neutral-950">
        <ul className="flex flex-col gap-1 text-sm font-medium">
          {summary.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-neutral-200 bg-white p-5">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">1 · Qué vendió ayer</p>
        {brief.yesterday.topSellers.length === 0 ? (
          <p className="text-xs text-neutral-400">Sin ventas ayer.</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {brief.yesterday.topSellers.map((s) => (
              <li key={s.title} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <span className="truncate text-neutral-800">{s.title}</span>
                <span className="flex shrink-0 gap-3 font-mono text-xs text-neutral-500">
                  <span>{s.units} u.</span>
                  <span className="text-neutral-900">{fmt(s.revenue)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 flex justify-between border-t border-neutral-100 pt-2 text-sm font-semibold">
          <span>{brief.yesterday.orders} órdenes</span>
          <span className="font-mono">{fmt(brief.yesterday.revenue)}</span>
        </div>
      </section>

      <section className="rounded-2xl border border-neutral-200 bg-white p-5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">2 · Cuánto quedó · 7 días</p>
          <Link href={`/dashboard/finanzas${q}`} className="text-[11px] font-medium text-neutral-500 hover:text-neutral-900">Ver Finanzas →</Link>
        </div>
        {brief.week ? (
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-sm text-neutral-600">Ingresos {fmt(brief.week.revenue)}</span>
            <span className={`font-mono text-2xl font-semibold ${brief.week.netProfit < 0 ? "text-red-600" : "text-neutral-900"}`}>
              {fmt(brief.week.netProfit)}
              {brief.week.marginPct !== null && <span className="ml-2 text-xs text-neutral-500">{brief.week.marginPct}% margen</span>}
            </span>
          </div>
        ) : (
          <p className="mt-2 text-xs text-neutral-500">
            Aún no hay días cerrados. El trabajo de las 7:00 AM cierra cada día con órdenes.
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-neutral-200 bg-white p-5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">3 · Qué se rompió</p>
          <Link href={`/dashboard/actividad${q}`} className="text-[11px] font-medium text-neutral-500 hover:text-neutral-900">Ver Actividad →</Link>
        </div>
        {brief.problems.length === 0 && brief.openExceptions === 0 ? (
          <p className="mt-2 text-xs text-neutral-400">Nada en las últimas 24 h.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1.5 text-xs">
            {brief.problems.map((p) => (
              <li key={p} className="text-red-600">• {p}</li>
            ))}
            {brief.openExceptions > 0 && (
              <li>
                <Link href={`/dashboard/exceptions${q}`} className="text-amber-700 underline">
                  {brief.openExceptions} incidencias abiertas en pedidos
                </Link>
              </li>
            )}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-neutral-200 bg-white p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">4 · Clientes y tienda</p>
        <ul className="mt-2 flex flex-col gap-1.5 text-xs text-neutral-700">
          <li>
            <Link href={`/dashboard/soporte${q}`} className="underline">Bandeja de soporte</Link>:{" "}
            {brief.support.drafts === 0
              ? "sin respuestas pendientes."
              : `${brief.support.drafts} ${brief.support.drafts === 1 ? "borrador espera" : "borradores esperan"} tu revisión${brief.support.needsHuman ? ` (${brief.support.needsHuman} los decide una persona)` : ""}.`}
          </li>
          <li>
            <Link href={`/dashboard/conversion${q}`} className="underline">Conversión</Link>:{" "}
            {brief.conversion.serious === 0
              ? "ningún producto con problemas graves."
              : `${brief.conversion.serious} ${brief.conversion.serious === 1 ? "producto con problemas graves" : "productos con problemas graves"}${brief.conversion.worst ? ` · peor: ${brief.conversion.worst.title} (${brief.conversion.worst.score}/100)` : ""}.`}
          </li>
          <li>
            <Link href={`/dashboard/canales${q}`} className="underline">Pauta 7 días</Link>:{" "}
            {brief.spendByChannel.length === 0 ? "sin pauta registrada." : brief.spendByChannel.map((c) => `${CHANNEL_LABEL[c.channel] ?? c.channel} ${fmt(c.spend)}`).join(" · ")}
          </li>
          <li>
            <Link href={`/dashboard/voz-del-cliente${q}`} className="underline">Voz del cliente</Link>:{" "}
            {brief.voice ? brief.voice.summary || "análisis listo." : "sin análisis esta semana."}
          </li>
        </ul>
      </section>

      <ApprovalQueue
        title="5 · Qué decidir ahora"
        storeId={storeId}
        items={brief.pending.items.map((a) => ({ ...a, executes: a.actionType in EXECUTORS }))}
        canDecide={canDecide}
        emptyText="Nada espera tu firma."
      />
    </div>
  );
}
