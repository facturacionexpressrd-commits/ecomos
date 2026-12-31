import { redirect } from "next/navigation";
import { getLocale, getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader } from "@/components/dashboard/ui/PageHeader";
import { AddCompetitorForm, AddAdForm, RowAction, ClassifyButton } from "@/components/competitors/CompetitorForms";
import { RunAgentButton } from "@/components/shared/RunAgentButton";
import { Findings } from "@/components/shared/Findings";
import { SCAN_AUDIT_ACTION } from "@/lib/limits";
import { readSavedScan, type Finding } from "@/lib/scan/scan";
import { daysRunning, googleTransparencyUrl, hostOf, metaAdLibraryUrl, TIKTOK_TOP_ADS_URL } from "@/lib/competitors/links";

// Competidores con datos reales: la tienda registra a quién sigue, abre sus anuncios en las
// bibliotecas públicas (Meta, Google, TikTok) y guarda los que le interesan. Los que llevan más
// días activos suelen ser los que funcionan. Claude clasifica el ángulo de cada anuncio guardado.

export default async function CompetitorsPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const { store: requestedStoreId } = await searchParams;
  const t = await getT();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const grants = await loadStoreAccessGrants(user.id);
  if (grants.length === 0) redirect("/dashboard");
  const storeId = requestedStoreId && grants.some((g) => g.storeId === requestedStoreId) ? requestedStoreId : grants[0].storeId;
  if (!hasCapability(grants, storeId, CAPABILITIES.storeRead)) {
    return <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">{t("common.noStoreAccess")}</div>;
  }
  const canManage = hasCapability(grants, storeId, CAPABILITIES.campaignsManage);
  const canAi = hasCapability(grants, storeId, CAPABILITIES.aiGenerate);

  const [competitors, angleGroups, unclassified, scanRows] = await Promise.all([
    prisma.competitor.findMany({
      where: { storeId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        website: true,
        facebookPage: true,
        ads: { orderBy: [{ firstSeen: "asc" }, { createdAt: "desc" }], select: { id: true, platform: true, adUrl: true, hook: true, offer: true, format: true, firstSeen: true, stillRunning: true, angle: true } },
      },
    }),
    prisma.competitorAd.groupBy({ by: ["angle"], where: { storeId, angle: { not: null }, stillRunning: true }, _count: { _all: true } }),
    prisma.competitorAd.count({ where: { storeId, angle: null } }),
    prisma.auditLog.findMany({
      where: { storeId, action: SCAN_AUDIT_ACTION, metadata: { path: ["kind"], equals: "competitor" } },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { metadata: true, createdAt: true },
    }),
  ]);
  // El escaneo más reciente de cada competidor que sí terminó.
  const scans = new Map<string, { findings: Finding[]; at: Date }>();
  for (const row of scanRows) {
    const s = readSavedScan(row.metadata);
    if (s?.target.kind === "competitor" && !scans.has(s.target.competitorId)) scans.set(s.target.competitorId, { findings: s.findings, at: row.createdAt });
  }
  const day = new Intl.DateTimeFormat((await getLocale()) === "en" ? "en-US" : "es-DO", { timeZone: "America/Santo_Domingo", dateStyle: "medium" });
  const now = new Date();
  const longest = competitors
    .flatMap((c) => c.ads.filter((a) => a.stillRunning).map((a) => ({ ...a, competitor: c.name, days: daysRunning(a.firstSeen, now) })))
    .filter((a) => a.days !== null)
    .sort((a, b) => (b.days ?? 0) - (a.days ?? 0))
    .slice(0, 5);
  const angles = angleGroups.sort((a, b) => b._count._all - a._count._all);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("comp.eyebrow")}
        title={t("comp.title")}
        subtitle={t("comp.subtitle")}
        action={canAi ? <ClassifyButton storeId={storeId} pending={unclassified} /> : undefined}
      />

      <p className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-xs text-neutral-600">
        {t("comp.apiNote")}{" "}
        <a href={TIKTOK_TOP_ADS_URL} target="_blank" rel="noopener noreferrer" className="underline">{t("comp.tiktokTop")}</a>.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">{t("comp.longest")}</p>
          {longest.length === 0 ? (
            <p className="text-sm text-neutral-500">{t("comp.longestEmpty")}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {longest.map((a) => (
                <li key={a.id}>
                  <p className="text-neutral-900">“{a.hook.slice(0, 160)}{a.hook.length > 160 ? "…" : ""}”</p>
                  <p className="text-xs text-neutral-500">{a.competitor} · {t("comp.days", { count: a.days ?? 0 })}{a.angle ? ` · ${a.angle}` : ""}{a.offer ? ` · ${a.offer}` : ""}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">{t("comp.angles")}</p>
          {angles.length === 0 ? (
            <p className="text-sm text-neutral-500">{t("comp.anglesEmpty")}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {angles.map((a) => (
                <li key={a.angle} className="flex justify-between">
                  <span className="text-neutral-900">{a.angle}</span>
                  <span className="font-mono text-neutral-600">{a._count._all}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {canManage && (
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="mb-2 text-sm font-medium text-neutral-900">{t("comp.add")}</p>
          <AddCompetitorForm storeId={storeId} />
        </div>
      )}

      {competitors.length === 0 && <p className="text-sm text-neutral-600">{t("comp.none")}</p>}

      {competitors.map((c) => {
        const domain = hostOf(c.website);
        const scan = scans.get(c.id);
        return (
          <div key={c.id} className="rounded-xl border border-neutral-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium text-neutral-900">{c.name}</p>
                <div className="mt-1 flex flex-wrap gap-3 text-xs">
                  <a href={metaAdLibraryUrl(c.name)} target="_blank" rel="noopener noreferrer" className="underline">{t("comp.metaAds")}</a>
                  {domain && <a href={googleTransparencyUrl(domain)} target="_blank" rel="noopener noreferrer" className="underline">{t("comp.googleAds")}</a>}
                  {c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" className="underline">{t("comp.website")}</a>}
                  {c.facebookPage && <a href={c.facebookPage} target="_blank" rel="noopener noreferrer" className="underline">Facebook</a>}
                </div>
              </div>
              {canManage && <RowAction url="/api/competitors" method="DELETE" payload={{ storeId, id: c.id }} label={t("comp.remove")} confirmLabel={t("comp.removeConfirm")} />}
            </div>

            {canAi && (
              <div className="mt-3">
                <RunAgentButton url="/api/ai/scan" payload={{ storeId, competitorId: c.id }} label={t("scan.competitor")} busyLabel={t("scan.working")} failText={t("scan.fail")} />
              </div>
            )}
            {scan && (
              <details className="mt-3" open>
                <summary className="cursor-pointer text-sm text-neutral-700">{t("scan.date", { date: day.format(scan.at) })}</summary>
                <Findings items={scan.findings} t={t} />
              </details>
            )}

            {c.ads.length > 0 && (
              <ul className="mt-3 divide-y divide-neutral-100">
                {c.ads.map((a) => {
                  const d = daysRunning(a.firstSeen, now);
                  return (
                    <li key={a.id} className={`flex flex-wrap items-start justify-between gap-2 py-2 text-sm ${a.stillRunning ? "" : "opacity-60"}`}>
                      <div className="min-w-0 flex-1">
                        <p className="text-neutral-900">“{a.hook}”</p>
                        <p className="text-xs text-neutral-500">
                          {a.platform}
                          {a.format ? ` · ${a.format}` : ""}
                          {d !== null ? ` · ${t("comp.days", { count: d })}` : ""}
                          {a.offer ? ` · ${a.offer}` : ""}
                          {a.angle ? ` · ${a.angle}` : ""}
                          {!a.stillRunning ? ` · ${t("comp.stopped")}` : ""}
                          {a.adUrl && (
                            <>
                              {" · "}
                              <a href={a.adUrl} target="_blank" rel="noopener noreferrer" className="underline">{t("comp.view")}</a>
                            </>
                          )}
                        </p>
                      </div>
                      {canManage && (
                        <div className="flex gap-3">
                          <RowAction url="/api/competitors/ads" method="PATCH" payload={{ storeId, id: a.id, stillRunning: !a.stillRunning }} label={a.stillRunning ? t("comp.markStopped") : t("comp.markRunning")} />
                          <RowAction url="/api/competitors/ads" method="DELETE" payload={{ storeId, id: a.id }} label={t("comp.delete")} confirmLabel={t("comp.deleteConfirm")} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {canManage && (
              <details className="mt-2">
                <summary className="cursor-pointer text-sm text-neutral-700">{t("comp.saveAdFrom", { name: c.name })}</summary>
                <AddAdForm storeId={storeId} competitorId={c.id} />
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}
