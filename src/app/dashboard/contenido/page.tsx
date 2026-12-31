import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { getLocale, getT } from "@/lib/i18n/server";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { RunAgentButton } from "@/components/shared/RunAgentButton";
import { CopyButton } from "@/components/shared/CopyButton";
import { DRAFT_AUDIT_ACTION } from "@/lib/limits";
import { DRAFT_KINDS, draftText, readSavedDraft, type Draft } from "@/lib/content/drafts";

// Social, Email y UGC Agent: borradores por producto. Aquí no se publica ni se envía nada.

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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

  const [products, saved] = await Promise.all([
    prisma.product.findMany({ where: { storeId, status: "ACTIVE" }, orderBy: { title: "asc" }, take: 100, select: { id: true, title: true } }),
    prisma.auditLog.findMany({ where: { storeId, action: DRAFT_AUDIT_ACTION }, orderBy: { createdAt: "desc" }, take: 500, select: { metadata: true, createdAt: true } }),
  ]);
  // El más reciente de cada producto y tipo que sí terminó.
  const latest = new Map<string, { draft: Draft; at: Date }>();
  for (const row of saved) {
    const s = readSavedDraft(row.metadata);
    const key = s && `${s.productId}:${s.draft.kind}`;
    if (s && key && !latest.has(key)) latest.set(key, { draft: s.draft, at: row.createdAt });
  }
  const day = new Intl.DateTimeFormat((await getLocale()) === "en" ? "en-US" : "es-DO", { timeZone: "America/Santo_Domingo", day: "numeric", month: "short" });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={t("content.eyebrow")} title={t("nav.content")} subtitle={t("content.subtitle")} />
      {products.length === 0 ? (
        <section className="rounded-2xl border border-neutral-200 bg-white">
          <EmptyState title={t("pos.emptyTitle")}>{t("pos.emptyBody")}</EmptyState>
        </section>
      ) : (
        <ul className="flex flex-col gap-3">
          {products.map((p) => (
            <li key={p.id} className="rounded-2xl border border-neutral-200 bg-white p-5">
              <p className="text-sm font-medium text-neutral-900">{p.title}</p>
              <div className="mt-3 grid gap-4 lg:grid-cols-3">
                {DRAFT_KINDS.map((kind) => {
                  const s = latest.get(`${p.id}:${kind}`);
                  return (
                    <div key={kind} className="flex flex-col gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">
                        {t(`content.kind.${kind}`)}
                        {s && <span className="font-normal normal-case tracking-normal"> · {day.format(s.at)}</span>}
                      </p>
                      {canGenerate && (
                        <RunAgentButton
                          url="/api/ai/drafts"
                          payload={{ storeId, productId: p.id, kind }}
                          label={t(s ? "content.again" : "content.write")}
                          busyLabel={t("content.working")}
                          failText={t("content.fail")}
                        />
                      )}
                      {s &&
                        draftText(s.draft).map((d) => (
                          <details key={d.label} className="rounded-lg border border-neutral-200 p-3">
                            <summary className="cursor-pointer text-xs font-medium text-neutral-900">{t(`content.label.${d.label}`)}</summary>
                            <p className="my-2 whitespace-pre-wrap break-words text-xs text-neutral-700">{d.text}</p>
                            <CopyButton text={d.text} />
                          </details>
                        ))}
                    </div>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
