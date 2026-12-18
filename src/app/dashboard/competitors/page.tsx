import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader } from "@/components/dashboard/ui/PageHeader";
import { AddCompetitorForm, AddAdForm, RowAction, ClassifyButton } from "@/components/competitors/CompetitorForms";
import { daysRunning, googleTransparencyUrl, hostOf, metaAdLibraryUrl, TIKTOK_TOP_ADS_URL } from "@/lib/competitors/links";

// Competidores con datos reales: la tienda registra a quién sigue, abre sus anuncios en las
// bibliotecas públicas (Meta, Google, TikTok) y guarda los que le interesan. Los que llevan más
// días activos suelen ser los que funcionan. Claude clasifica el ángulo de cada anuncio guardado.

export default async function CompetitorsPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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
  const canManage = hasCapability(grants, storeId, CAPABILITIES.campaignsManage);
  const canAi = hasCapability(grants, storeId, CAPABILITIES.aiGenerate);

  const [competitors, angleGroups, unclassified] = await Promise.all([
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
  ]);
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
        eyebrow="Inteligencia"
        title="Competidores"
        subtitle="Sigue a tus competidores, abre sus anuncios en las bibliotecas públicas y guarda los que llevan tiempo corriendo: esos son los que les funcionan."
        action={canAi ? <ClassifyButton storeId={storeId} pending={unclassified} /> : undefined}
      />

      <p className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-xs text-neutral-600">
        La API de Meta solo entrega anuncios comerciales mostrados en la Unión Europea, así que EcomOS te abre la biblioteca pública y tú guardas lo que te sirve. También:{" "}
        <a href={TIKTOK_TOP_ADS_URL} target="_blank" rel="noopener noreferrer" className="underline">Top Ads de TikTok</a>.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">Anuncios con más días activos</p>
          {longest.length === 0 ? (
            <p className="text-sm text-neutral-500">Guarda anuncios con su fecha de “activo desde” para ver cuáles duran más.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {longest.map((a) => (
                <li key={a.id}>
                  <p className="text-neutral-900">“{a.hook.slice(0, 160)}{a.hook.length > 160 ? "…" : ""}”</p>
                  <p className="text-xs text-neutral-500">{a.competitor} · {a.days} días{a.angle ? ` · ${a.angle}` : ""}{a.offer ? ` · ${a.offer}` : ""}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">Ángulos que más usan (anuncios activos)</p>
          {angles.length === 0 ? (
            <p className="text-sm text-neutral-500">Sin ángulos clasificados todavía.</p>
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
          <p className="mb-2 text-sm font-medium text-neutral-900">Agregar competidor</p>
          <AddCompetitorForm storeId={storeId} />
        </div>
      )}

      {competitors.length === 0 && <p className="text-sm text-neutral-600">Aún no sigues a ningún competidor.</p>}

      {competitors.map((c) => {
        const domain = hostOf(c.website);
        return (
          <div key={c.id} className="rounded-xl border border-neutral-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium text-neutral-900">{c.name}</p>
                <div className="mt-1 flex flex-wrap gap-3 text-xs">
                  <a href={metaAdLibraryUrl(c.name)} target="_blank" rel="noopener noreferrer" className="underline">Anuncios en Meta</a>
                  {domain && <a href={googleTransparencyUrl(domain)} target="_blank" rel="noopener noreferrer" className="underline">Anuncios en Google</a>}
                  {c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" className="underline">Web</a>}
                  {c.facebookPage && <a href={c.facebookPage} target="_blank" rel="noopener noreferrer" className="underline">Facebook</a>}
                </div>
              </div>
              {canManage && <RowAction url="/api/competitors" method="DELETE" payload={{ storeId, id: c.id }} label="Quitar" confirmLabel="¿Quitar con sus anuncios?" />}
            </div>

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
                          {d !== null ? ` · ${d} días` : ""}
                          {a.offer ? ` · ${a.offer}` : ""}
                          {a.angle ? ` · ${a.angle}` : ""}
                          {!a.stillRunning ? " · ya no corre" : ""}
                          {a.adUrl && (
                            <>
                              {" · "}
                              <a href={a.adUrl} target="_blank" rel="noopener noreferrer" className="underline">ver</a>
                            </>
                          )}
                        </p>
                      </div>
                      {canManage && (
                        <div className="flex gap-3">
                          <RowAction url="/api/competitors/ads" method="PATCH" payload={{ storeId, id: a.id, stillRunning: !a.stillRunning }} label={a.stillRunning ? "Ya no corre" : "Sigue corriendo"} />
                          <RowAction url="/api/competitors/ads" method="DELETE" payload={{ storeId, id: a.id }} label="Borrar" confirmLabel="¿Borrar?" />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {canManage && (
              <details className="mt-2">
                <summary className="cursor-pointer text-sm text-neutral-700">Guardar un anuncio de {c.name}</summary>
                <AddAdForm storeId={storeId} competitorId={c.id} />
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}
