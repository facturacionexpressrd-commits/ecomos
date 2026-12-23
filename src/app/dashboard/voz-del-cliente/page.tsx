import { redirect } from "next/navigation";
import { getT, getLocale } from "@/lib/i18n/server";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader } from "@/components/dashboard/ui/PageHeader";
import { AnalyzeButton, ReviewImport } from "@/components/voice/VoiceActions";
import type { VoiceInsightData, VoiceTheme } from "@/lib/voice/analyze";

// Voz del cliente con datos reales: reseñas importadas (CSV de la app de reseñas) + mensajes de la
// Bandeja de soporte. Claude agrupa temas y propone hooks; las citas se verifican contra el texto
// real y los conteos se muestran como aproximados.

const fmtDate = (d: Date, locale: string) => d.toLocaleString(locale, { timeZone: "America/Santo_Domingo", dateStyle: "medium", timeStyle: "short" });

function ThemeList({ title, items, tone, empty }: { title: string; items: VoiceTheme[]; tone: string; empty: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4">
      <p className={`mb-3 text-xs font-semibold uppercase tracking-wide ${tone}`}>{title}</p>
      {items.length === 0 ? (
        <p className="text-sm text-neutral-500">{empty}</p>
      ) : (
        <ul className="space-y-3">
          {items.map((t) => (
            <li key={t.theme} className="text-sm">
              <p className="text-neutral-900">
                {t.theme} <span className="text-xs text-neutral-400">· ~{t.count}</span>
              </p>
              {t.quote && <p className="mt-0.5 text-neutral-600">“{t.quote}”</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function VoicePage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const { store: requestedStoreId } = await searchParams;
  const t = await getT();
  const locale = (await getLocale()) === "en" ? "en-US" : "es-DO";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const grants = await loadStoreAccessGrants(user.id);
  if (grants.length === 0) redirect("/dashboard");
  const storeId = requestedStoreId && grants.some((g) => g.storeId === requestedStoreId) ? requestedStoreId : grants[0].storeId;
  if (!hasCapability(grants, storeId, CAPABILITIES.storeRead)) {
    return <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">{t("voice.noAccess")}</div>;
  }
  const canAnalyze = hasCapability(grants, storeId, CAPABILITIES.aiGenerate);
  const canImport = hasCapability(grants, storeId, CAPABILITIES.productsManage);

  const [ratingGroups, reviewCount, insight, messageCount, byProduct, recentLow] = await Promise.all([
    prisma.customerReview.groupBy({ by: ["rating"], where: { storeId, rating: { not: null } }, _count: { _all: true } }),
    prisma.customerReview.count({ where: { storeId } }),
    prisma.voiceInsight.findFirst({ where: { storeId }, orderBy: { createdAt: "desc" }, select: { data: true, createdAt: true, reviewCount: true, messageCount: true } }),
    prisma.supportMessage.count({ where: { storeId, direction: "inbound", ticket: { channel: { in: ["email", "whatsapp"] } } } }),
    prisma.customerReview.groupBy({ by: ["productId"], where: { storeId, productId: { not: null }, rating: { not: null } }, _avg: { rating: true }, _count: { _all: true } }),
    prisma.customerReview.findMany({ where: { storeId, rating: { lte: 2 } }, orderBy: [{ reviewedAt: "desc" }, { createdAt: "desc" }], take: 5, select: { id: true, body: true, rating: true, product: { select: { title: true } } } }),
  ]);
  const products = byProduct.length
    ? await prisma.product.findMany({ where: { storeId, id: { in: byProduct.map((p) => p.productId!) } }, select: { id: true, title: true } })
    : [];
  const titleOf = new Map(products.map((p) => [p.id, p.title]));

  const rated = ratingGroups.reduce((s, g) => s + g._count._all, 0);
  const avg = rated ? ratingGroups.reduce((s, g) => s + (g.rating ?? 0) * g._count._all, 0) / rated : null;
  const dist = [5, 4, 3, 2, 1].map((star) => ({ star, n: ratingGroups.find((g) => g.rating === star)?._count._all ?? 0 }));
  const data = insight?.data as VoiceInsightData | undefined;
  const worstProducts = byProduct
    .filter((p) => p._count._all >= 2)
    .sort((a, b) => (a._avg.rating ?? 5) - (b._avg.rating ?? 5))
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("voice.eyebrow")}
        title={t("voice.title")}
        subtitle={t("voice.subtitle")}
        action={canAnalyze ? <AnalyzeButton storeId={storeId} /> : undefined}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">{t("voice.reviews")}</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-neutral-900">{reviewCount}</p>
          <p className="text-[11px] text-neutral-500">{t("voice.supportCount", { count: messageCount })}</p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">{t("voice.avg")}</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-neutral-900">{avg !== null ? `${avg.toFixed(1)}★` : "—"}</p>
          <p className="text-[11px] text-neutral-500">{t("voice.rated", { count: rated })}</p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="mb-1 text-xs uppercase tracking-wide text-neutral-500">{t("voice.distribution")}</p>
          {dist.map((d) => (
            <div key={d.star} className="flex items-center gap-2 text-xs">
              <span className="w-6 text-neutral-500">{d.star}★</span>
              <div className="h-1.5 flex-1 rounded bg-neutral-100">
                <div className="h-1.5 rounded bg-amber-400" style={{ width: `${rated ? (d.n / rated) * 100 : 0}%` }} />
              </div>
              <span className="w-8 text-right text-neutral-500">{d.n}</span>
            </div>
          ))}
        </div>
      </div>

      {data ? (
        <>
          <div className="rounded-xl border border-neutral-200 bg-white p-4 text-sm">
            <p className="text-neutral-900">{data.summary}</p>
            <p className="mt-1 text-[11px] text-neutral-500">
              {t("voice.analysis", { date: fmtDate(insight!.createdAt, locale), reviews: insight!.reviewCount, messages: insight!.messageCount })}
            </p>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <ThemeList empty={t("voice.nothing")} title={t("voice.love")} items={data.praise} tone="text-lime-700" />
            <ThemeList empty={t("voice.nothing")} title={t("voice.complaints")} items={data.complaints} tone="text-red-700" />
            <ThemeList empty={t("voice.nothing")} title={t("voice.questions")} items={data.questions} tone="text-sky-700" />
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">{t("voice.hooks")}</p>
              <Link href={`/dashboard/estudio-creativo?store=${storeId}`} className="text-xs underline">{t("voice.toStudio")}</Link>
            </div>
            {data.hooks.length === 0 ? (
              <p className="text-sm text-neutral-500">{t("voice.noHooks")}</p>
            ) : (
              <ul className="space-y-2">
                {data.hooks.map((h) => (
                  <li key={h.hook} className="text-sm">
                    <p className="text-neutral-900">“{h.hook}”</p>
                    <p className="text-xs text-neutral-500">
                      {h.angle}
                      {h.basedOn ? ` · ${t("voice.basedOn", { source: h.basedOn })}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          {t("voice.noAnalysis")}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">{t("voice.worst")}</p>
          {worstProducts.length === 0 ? (
            <p className="text-sm text-neutral-500">{t("voice.worstEmpty")}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {worstProducts.map((p) => (
                <li key={p.productId} className="flex justify-between gap-2">
                  <Link href={`/dashboard/products/${p.productId}?store=${storeId}`} className="truncate text-neutral-900 underline">{titleOf.get(p.productId!) ?? t("voice.product")}</Link>
                  <span className="whitespace-nowrap font-mono text-neutral-600">{(p._avg.rating ?? 0).toFixed(1)}★ · {p._count._all}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">{t("voice.recentLow")}</p>
          {recentLow.length === 0 ? (
            <p className="text-sm text-neutral-500">{t("voice.noneLow")}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {recentLow.map((r) => (
                <li key={r.id}>
                  <p className="text-neutral-900">“{r.body.slice(0, 220)}{r.body.length > 220 ? "…" : ""}”</p>
                  <p className="text-xs text-neutral-500">{r.rating}★{r.product ? ` · ${r.product.title}` : ""}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {canImport && (
        <details className="rounded-xl border border-neutral-200 bg-white p-4" open={reviewCount === 0}>
          <summary className="cursor-pointer text-sm font-medium text-neutral-900">{t("voice.import")}</summary>
          <div className="mt-3">
            <ReviewImport storeId={storeId} />
          </div>
        </details>
      )}
    </div>
  );
}
