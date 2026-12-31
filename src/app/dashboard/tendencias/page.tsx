import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { getLocale, getT } from "@/lib/i18n/server";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { RunAgentButton } from "@/components/shared/RunAgentButton";
import { Findings } from "@/components/shared/Findings";
import { SCAN_AUDIT_ACTION } from "@/lib/limits";
import { readSavedScan } from "@/lib/scan/scan";

// Trend Agent: qué se mueve en el nicho, con fuentes. Busca solo cuando una persona lo pide.

export default async function TrendsPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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
  const t = await getT();
  if (!hasCapability(grants, storeId, CAPABILITIES.storeRead)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
        {t("common.noAccessStore")}
      </div>
    );
  }
  const canGenerate = hasCapability(grants, storeId, CAPABILITIES.aiGenerate);

  const rows = await prisma.auditLog.findMany({
    where: { storeId, action: SCAN_AUDIT_ACTION, metadata: { path: ["kind"], equals: "trends" } },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, metadata: true, createdAt: true },
  });
  const scans = rows
    .flatMap((r) => {
      const s = readSavedScan(r.metadata);
      return s ? [{ id: r.id, at: r.createdAt, findings: s.findings }] : [];
    })
    .slice(0, 5);
  const day = new Intl.DateTimeFormat((await getLocale()) === "en" ? "en-US" : "es-DO", { timeZone: "America/Santo_Domingo", dateStyle: "medium" });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={t("trends.eyebrow")}
        title={t("nav.trends")}
        subtitle={t("trends.subtitle")}
        action={canGenerate ? <RunAgentButton url="/api/ai/scan" payload={{ storeId }} label={t("trends.run")} busyLabel={t("scan.working")} failText={t("scan.fail")} /> : undefined}
      />
      {scans.length === 0 ? (
        <section className="rounded-2xl border border-neutral-200 bg-white">
          <EmptyState title={t("trends.emptyTitle")}>{t("trends.emptyBody")}</EmptyState>
        </section>
      ) : (
        scans.map((s, n) => (
          <details key={s.id} open={n === 0} className="rounded-2xl border border-neutral-200 bg-white px-5 py-4">
            <summary className="cursor-pointer text-sm font-medium text-neutral-900">{t("scan.date", { date: day.format(s.at) })}</summary>
            <div className="mt-2">
              <Findings items={s.findings} t={t} />
            </div>
          </details>
        ))
      )}
    </div>
  );
}
