import { redirect } from "next/navigation";
import { getT, getLocale } from "@/lib/i18n/server";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { LiveTicker } from "@/components/orchestrator/LiveTicker";
import { moduleName } from "@/lib/i18n/module-name";
import { ACTIVITY_MODULES, describeActivity, type ActivityModule, type ActivityStatus } from "@/lib/activity";

// Datos y Observabilidad (módulo 06): registro real de lo que hicieron los agentes, los trabajos
// automáticos y las personas en esta tienda, desde AuditLog. Solo se muestran textos armados con
// campos seguros de metadata (ver src/lib/activity.ts), nunca la metadata cruda.

const WINDOW_DAYS = 7;
const TZ = "America/Santo_Domingo";

const STATUS_TONE: Record<ActivityStatus, string> = {
  auto: "bg-lime-100 text-lime-800",
  persona: "bg-sky-50 text-sky-700",
  aprobado: "bg-emerald-50 text-emerald-700",
  rechazado: "bg-neutral-100 text-neutral-600",
  error: "bg-red-50 text-red-700",
};

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ store?: string; modulo?: string }>;
}) {
  const { store: requestedStoreId, modulo } = await searchParams;

  const t = await getT();
  const locale = (await getLocale()) === "en" ? "en-US" : "es-DO";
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
        {t("actp.noAccess")}
      </div>
    );
  }

  const since = new Date();
  since.setUTCDate(since.getUTCDate() - WINDOW_DAYS);
  const rows = await prisma.auditLog.findMany({
    where: { storeId, createdAt: { gte: since } },
    orderBy: { createdAt: "desc" },
    take: 300,
    select: { id: true, action: true, metadata: true, userId: true, createdAt: true, user: { select: { name: true } } },
  });

  const lines = rows.map((r) => ({
    id: r.id,
    at: r.createdAt,
    actor: r.userId ? (r.user?.name ?? t("actp.member")) : t("actp.auto"),
    ...describeActivity(r, t),
  }));

  const activeModule: ActivityModule | undefined = ACTIVITY_MODULES.find((m) => m === modulo);
  const visible = activeModule ? lines.filter((l) => l.module === activeModule) : lines;

  const count = (s: ActivityStatus) => lines.filter((l) => l.status === s).length;
  const summary = [
    { label: t("actp.events", { days: WINDOW_DAYS }), value: lines.length },
    { label: t("actp.automatic"), value: count("auto") },
    { label: t("actp.people"), value: count("persona") + count("aprobado") + count("rechazado") },
    { label: t("actp.errors"), value: count("error"), alert: count("error") > 0 },
  ];
  const perModule = ACTIVITY_MODULES.map((m) => ({ module: m, n: lines.filter((l) => l.module === m).length }));

  const fmtTime = new Intl.DateTimeFormat(locale, { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
  const fmtDay = new Intl.DateTimeFormat(locale, { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
  const href = (m?: ActivityModule) => `/dashboard/actividad?store=${storeId}${m ? `&modulo=${encodeURIComponent(m)}` : ""}`;

  return (
    <div className="flex flex-col gap-6">
      <LiveTicker storeId={storeId} />

      <PageHeader
        eyebrow={t("actp.eyebrow")}
        title={t("actp.title")}
        subtitle={t("actp.subtitle")}
        action={
          <span className="rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-medium text-white">
            {t("actp.window", { days: WINDOW_DAYS })}
          </span>
        }
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summary.map((k) => (
          <div key={k.label} className="rounded-2xl border border-neutral-200 bg-white p-4">
            <p className={`font-mono text-2xl font-semibold ${k.alert ? "text-red-600" : "text-neutral-900"}`}>{k.value}</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.12em] text-neutral-500">{k.label}</p>
          </div>
        ))}
      </section>

      {lines.length === 0 ? (
        <EmptyState title={t("actp.emptyTitle")}>
          {t("actp.emptyBody")}
        </EmptyState>
      ) : (
        <section className="rounded-2xl border border-neutral-200 bg-white">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-5 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{t("actp.log")}</p>
            <nav className="flex flex-wrap gap-1.5">
              <Link
                href={href()}
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${!activeModule ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"}`}
              >
                {t("actp.all", { count: lines.length })}
              </Link>
              {perModule
                .filter((p) => p.n > 0)
                .map((p) => (
                  <Link
                    key={p.module}
                    href={href(p.module)}
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${activeModule === p.module ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"}`}
                  >
                    {moduleName(t, p.module)} · {p.n}
                  </Link>
                ))}
            </nav>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-[0.12em] text-neutral-400">
                  <th className="px-5 py-2 font-medium">{t("actp.col.when")}</th>
                  <th className="px-3 py-2 font-medium">{t("actp.col.agent")}</th>
                  <th className="px-3 py-2 font-medium">{t("actp.col.module")}</th>
                  <th className="px-3 py-2 font-medium">{t("actp.col.what")}</th>
                  <th className="px-3 py-2 font-medium">{t("actp.col.who")}</th>
                  <th className="px-5 py-2 text-right font-medium">{t("actp.col.status")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {visible.map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap px-5 py-2 font-mono text-[11px] text-neutral-500">
                      <span className="capitalize">{fmtDay.format(l.at)}</span> · {fmtTime.format(l.at)}
                    </td>
                    <td className="px-3 py-2 font-medium text-neutral-900">{l.agent}</td>
                    <td className="px-3 py-2 text-xs text-neutral-500">{moduleName(t, l.module)}</td>
                    <td className="px-3 py-2 text-xs text-neutral-700">{l.text}</td>
                    <td className="px-3 py-2 text-xs text-neutral-500">{l.actor}</td>
                    <td className="px-5 py-2 text-right">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_TONE[l.status]}`}>{t(`actp.st.${l.status}`)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 300 && (
            <p className="border-t border-neutral-100 px-5 py-2.5 text-[11px] text-neutral-400">{t("actp.latest")}</p>
          )}
        </section>
      )}
    </div>
  );
}
