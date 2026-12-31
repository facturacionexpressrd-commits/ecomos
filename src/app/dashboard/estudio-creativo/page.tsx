import { redirect } from "next/navigation";
import { getT } from "@/lib/i18n/server";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { LiveTicker } from "@/components/orchestrator/LiveTicker";
import { ApprovalQueue, type PendingApproval } from "@/components/orchestrator/ApprovalQueue";
import { CreativeGenerator } from "@/components/creative/CreativeGenerator";
import { AD_FORMATS, photoUrl, type AdFormat } from "@/lib/content/ad-image";
import { SubmitIdeaButton } from "@/components/creative/SubmitIdeaButton";

// Estudio Creativo con datos reales: las ideas (CreativeIdea) que escribe Claude por producto con
// /api/ai/creative/concepts, y su paso por la cola de aprobación como "creative_approval".
// Aprobar un creativo solo registra la luz verde: ese tipo no tiene ejecutor, nada sale a Meta.

const WINDOW_DAYS = 30;

type IdeaStatus = "nueva" | "esperando" | "aprobada" | "rechazada";
const STATUS_TONE: Record<IdeaStatus, string> = {
  nueva: "bg-neutral-100 text-neutral-600",
  esperando: "bg-pink-50 text-pink-700",
  aprobada: "bg-lime-100 text-lime-800",
  rechazada: "bg-red-50 text-red-700",
};

const ideaIdOf = (data: unknown): string | null =>
  data && typeof data === "object" && !Array.isArray(data) && typeof (data as { ideaId?: unknown }).ideaId === "string"
    ? (data as { ideaId: string }).ideaId
    : null;

export default async function CreativeStudioPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const { store: requestedStoreId } = await searchParams;

  const t = await getT();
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
        {t("studio.noAccess")}
      </div>
    );
  }
  const canGenerate = hasCapability(grants, storeId, CAPABILITIES.aiGenerate);
  const canDecide = hasCapability(grants, storeId, CAPABILITIES.approvalsDecide);

  const since = new Date();
  since.setUTCDate(since.getUTCDate() - WINDOW_DAYS);

  const [products, ideas, approvals, reviewCount] = await Promise.all([
    prisma.product.findMany({
      where: { storeId },
      orderBy: { title: "asc" },
      take: 200,
      select: { id: true, title: true },
    }),
    prisma.creativeIdea.findMany({
      where: { storeId, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        productId: true,
        headlineText: true,
        headlineHook: true,
        headlineCta: true,
        imageConceptText: true,
        videoConceptText: true,
        targetAudience: true,
        emotionalApeals: true,
        product: { select: { title: true, raw: true } },
      },
    }),
    prisma.approvalAction.findMany({
      where: { storeId, actionType: "creative_approval" },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, title: true, description: true, priority: true, actionType: true, status: true, data: true },
    }),
    prisma.customerReview.count({ where: { storeId, productId: { not: null } } }),
  ]);

  const statusByIdea = new Map<string, IdeaStatus>();
  for (const a of approvals) {
    const ideaId = ideaIdOf(a.data);
    if (!ideaId || statusByIdea.has(ideaId)) continue;
    statusByIdea.set(ideaId, a.status === "pending" ? "esperando" : a.status === "rejected" ? "rechazada" : "aprobada");
  }

  const queue: PendingApproval[] = approvals
    .filter((a) => a.status === "pending")
    .slice(0, 10)
    .map((a) => ({
      id: a.id,
      title: a.title,
      description: a.description,
      priority: a.priority,
      actionType: a.actionType,
      executes: false,
    }));

  const productsWithIdeas = new Set(ideas.map((i) => i.productId)).size;
  const approvedCount = approvals.filter((a) => a.status === "approved" || a.status === "completed").length;

  return (
    <div className="flex flex-col gap-6">
      <LiveTicker storeId={storeId} />

      <PageHeader
        eyebrow={t("studio.eyebrow")}
        title={t("studio.title")}
        subtitle={t("studio.subtitle")}
        action={
          <span className="rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-medium text-white">
            {t("studio.window", { days: WINDOW_DAYS })}
          </span>
        }
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: t("studio.kpi.ideas"), value: ideas.length },
          { label: t("studio.kpi.products"), value: productsWithIdeas },
          { label: t("studio.kpi.waiting"), value: queue.length },
          { label: t("studio.kpi.approved"), value: approvedCount },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-neutral-200 bg-white p-4">
            <p className="font-mono text-2xl font-semibold text-neutral-900">{k.value}</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.12em] text-neutral-500">{k.label}</p>
          </div>
        ))}
      </section>

      <CreativeGenerator storeId={storeId} products={products} canGenerate={canGenerate} />

      <p className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2.5 text-[11px] text-neutral-500">
        {reviewCount > 0 ? t("studio.noteReviews", { count: reviewCount }) : t("studio.note")}{" "}
        {reviewCount === 0 && (
          <Link href={`/dashboard/voz-del-cliente?store=${storeId}`} className="underline">
            {t("studio.importReviews")}
          </Link>
        )}
      </p>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <section className="flex flex-col gap-3">
          {ideas.length === 0 ? (
            <EmptyState title={t("studio.emptyTitle")}>
              {t("studio.emptyBody")}
            </EmptyState>
          ) : (
            ideas.map((idea) => {
              const status = statusByIdea.get(idea.id) ?? "nueva";
              return (
                <article key={idea.id} className="rounded-2xl border border-neutral-200 bg-white p-5">
                  <header className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-400">{idea.product.title}</p>
                      <p className="mt-1 text-base font-semibold text-neutral-900">“{idea.headlineHook}”</p>
                      <p className="mt-0.5 text-sm text-neutral-600">{idea.headlineText}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_TONE[status]}`}>{t(`studio.status.${status}`)}</span>
                      {status === "nueva" && <SubmitIdeaButton storeId={storeId} ideaId={idea.id} disabled={!canGenerate} />}
                    </div>
                  </header>
                  <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="rounded-lg bg-neutral-50 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-500">{t("studio.video")}</p>
                      <p className="mt-1 text-xs text-neutral-700">{idea.videoConceptText}</p>
                    </div>
                    <div className="rounded-lg bg-neutral-50 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-500">{t("studio.image")}</p>
                      <p className="mt-1 text-xs text-neutral-700">{idea.imageConceptText}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                    <span className="text-neutral-500">{t(photoUrl(idea.product.raw) ? "studio.download" : "studio.noPhoto")}</span>
                    {photoUrl(idea.product.raw) &&
                      (Object.keys(AD_FORMATS) as AdFormat[]).map((f) => (
                        <a key={f} href={`/api/creative/image?storeId=${storeId}&ideaId=${idea.id}&format=${f}`} target="_blank" rel="noopener" className="font-medium text-neutral-900 underline">
                          {t(`studio.format.${f}`)}
                        </a>
                      ))}
                  </div>
                  <footer className="mt-3 flex flex-wrap items-center gap-1.5 text-[10px]">
                    {idea.targetAudience && (
                      <span className="rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-700">{t("studio.audience")} {idea.targetAudience}</span>
                    )}
                    {idea.headlineCta && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-700">CTA: {idea.headlineCta}</span>
                    )}
                    {idea.emotionalApeals.map((a, i) => (
                      <span key={`${i}-${a}`} className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-600">{a}</span>
                    ))}
                  </footer>
                </article>
              );
            })
          )}
        </section>

        <div className="flex flex-col gap-3">
          <ApprovalQueue
            title={t("studio.queue")}
            storeId={storeId}
            items={queue}
            canDecide={canDecide}
            emptyText={t("studio.queueEmpty")}
          />
          <p className="px-1 text-[11px] text-neutral-400">
            {t("studio.footer")}{" "}
            <Link href={`/dashboard/meta/campaigns?store=${storeId}`} className="underline">
              {t("studio.campaigns")}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
