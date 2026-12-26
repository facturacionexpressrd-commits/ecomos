import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { getLocale, getT } from "@/lib/i18n/server";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { PositioningButton } from "@/components/positioning/PositioningButton";
import { POSITIONING_AUDIT_ACTION } from "@/lib/limits";
import { readSaved } from "@/lib/positioning/positioning";

// Positioning Agent: propuesta por producto, a pedido. Solo sugiere; no cambia la tienda.

export default async function PositioningPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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
    prisma.auditLog.findMany({
      where: { storeId, action: POSITIONING_AUDIT_ACTION },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: { metadata: true, createdAt: true },
    }),
  ]);
  // La más reciente de cada producto que sí terminó.
  const latest = new Map<string, { result: NonNullable<ReturnType<typeof readSaved>>["result"]; at: Date }>();
  for (const row of saved) {
    const s = readSaved(row.metadata);
    if (s && !latest.has(s.productId)) latest.set(s.productId, { result: s.result, at: row.createdAt });
  }
  const locale = (await getLocale()) === "en" ? "en-US" : "es-DO";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={t("pos.eyebrow")} title={t("nav.positioning")} subtitle={t("pos.subtitle")} />
      {products.length === 0 ? (
        <section className="rounded-2xl border border-neutral-200 bg-white">
          <EmptyState title={t("pos.emptyTitle")}>{t("pos.emptyBody")}</EmptyState>
        </section>
      ) : (
        <ul className="flex flex-col gap-3">
          {products.map((p) => {
            const s = latest.get(p.id);
            return (
              <li key={p.id} className="rounded-2xl border border-neutral-200 bg-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-neutral-900">{p.title}</p>
                    {s && <p className="text-[11px] text-neutral-400">{t("pos.date", { date: s.at.toLocaleDateString(locale) })}</p>}
                  </div>
                  {canGenerate && <PositioningButton storeId={storeId} productId={p.id} again={!!s} />}
                </div>
                {s && (
                  <dl className="mt-4 grid gap-4 text-sm lg:grid-cols-3">
                    {[
                      { label: t("pos.audience"), text: s.result.audience },
                      { label: t("pos.difference"), text: s.result.difference },
                      { label: t("pos.message"), text: s.result.message },
                    ].map((x) => (
                      <div key={x.label}>
                        <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">{x.label}</dt>
                        <dd className="mt-1 text-neutral-800">{x.text}</dd>
                      </div>
                    ))}
                    {[
                      { label: t("pos.proof"), items: s.result.proof, none: t("pos.noProof") },
                      { label: t("pos.missing"), items: s.result.missing, none: "—" },
                    ].map((x) => (
                      <div key={x.label}>
                        <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">{x.label}</dt>
                        {(x.items.length ? x.items : [x.none]).map((i) => (
                          <dd key={i} className="mt-1 text-xs text-neutral-600">{i}</dd>
                        ))}
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
