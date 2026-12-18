import { redirect } from "next/navigation";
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

const fmtDate = (d: Date) => d.toLocaleString("es-DO", { timeZone: "America/Santo_Domingo", dateStyle: "medium", timeStyle: "short" });

function ThemeList({ title, items, tone }: { title: string; items: VoiceTheme[]; tone: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4">
      <p className={`mb-3 text-xs font-semibold uppercase tracking-wide ${tone}`}>{title}</p>
      {items.length === 0 ? (
        <p className="text-sm text-neutral-500">Nada destacado.</p>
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
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const grants = await loadStoreAccessGrants(user.id);
  if (grants.length === 0) redirect("/dashboard");
  const storeId = requestedStoreId && grants.some((g) => g.storeId === requestedStoreId) ? requestedStoreId : grants[0].storeId;
  if (!hasCapability(grants, storeId, CAPABILITIES.storeRead)) {
    return <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">No tienes acceso a esta tienda.</div>;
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
        eyebrow="Marketing"
        title="Voz del cliente"
        subtitle="Lo que dicen tus clientes en reseñas y en soporte, agrupado por temas, con hooks para tus anuncios sacados de sus propias palabras."
        action={canAnalyze ? <AnalyzeButton storeId={storeId} /> : undefined}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Reseñas</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-neutral-900">{reviewCount}</p>
          <p className="text-[11px] text-neutral-500">+ {messageCount} mensajes de soporte</p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Calificación promedio</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-neutral-900">{avg !== null ? `${avg.toFixed(1)}★` : "—"}</p>
          <p className="text-[11px] text-neutral-500">{rated} con estrellas</p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="mb-1 text-xs uppercase tracking-wide text-neutral-500">Distribución</p>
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
              Análisis del {fmtDate(insight!.createdAt)} sobre {insight!.reviewCount} reseñas y {insight!.messageCount} mensajes. Los conteos son aproximados; las citas están verificadas contra el texto real.
            </p>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <ThemeList title="Lo que aman" items={data.praise} tone="text-lime-700" />
            <ThemeList title="De qué se quejan" items={data.complaints} tone="text-red-700" />
            <ThemeList title="Qué preguntan" items={data.questions} tone="text-sky-700" />
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Hooks para anuncios</p>
              <Link href={`/dashboard/estudio-creativo?store=${storeId}`} className="text-xs underline">Llevar al Estudio creativo</Link>
            </div>
            {data.hooks.length === 0 ? (
              <p className="text-sm text-neutral-500">Sin hooks en este análisis.</p>
            ) : (
              <ul className="space-y-2">
                {data.hooks.map((h) => (
                  <li key={h.hook} className="text-sm">
                    <p className="text-neutral-900">“{h.hook}”</p>
                    <p className="text-xs text-neutral-500">
                      {h.angle}
                      {h.basedOn ? ` · sale de: ${h.basedOn}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          Aún no hay análisis. Importa reseñas (o espera mensajes en la Bandeja de soporte) y pulsa <b>Analizar con IA</b>.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">Productos peor calificados</p>
          {worstProducts.length === 0 ? (
            <p className="text-sm text-neutral-500">Hace falta al menos 2 reseñas por producto emparejadas con tu catálogo.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {worstProducts.map((p) => (
                <li key={p.productId} className="flex justify-between gap-2">
                  <Link href={`/dashboard/products/${p.productId}?store=${storeId}`} className="truncate text-neutral-900 underline">{titleOf.get(p.productId!) ?? "Producto"}</Link>
                  <span className="whitespace-nowrap font-mono text-neutral-600">{(p._avg.rating ?? 0).toFixed(1)}★ · {p._count._all}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">Últimas reseñas de 1–2★</p>
          {recentLow.length === 0 ? (
            <p className="text-sm text-neutral-500">Ninguna.</p>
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
          <summary className="cursor-pointer text-sm font-medium text-neutral-900">Importar reseñas (CSV)</summary>
          <div className="mt-3">
            <ReviewImport storeId={storeId} />
          </div>
        </details>
      )}
    </div>
  );
}
