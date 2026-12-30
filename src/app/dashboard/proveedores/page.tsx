import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { getLocale, getT } from "@/lib/i18n/server";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { flagQuality } from "@/lib/suppliers/quality";
import { scoreSupplier } from "@/lib/suppliers/scoring";
import { negotiationDraft, negotiationTargets } from "@/lib/suppliers/negotiation";

// QC, Supplier Scoring y Negotiation Agent: calidad, nota de cada proveedor y dónde renegociar.
const card = "rounded-2xl border border-neutral-200 bg-white";
const cardTitle = "text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500";

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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
  if (!hasCapability(grants, storeId, CAPABILITIES.ordersRead)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
        {t("common.noAccessStore")}
      </div>
    );
  }

  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 90);
  const [products, latestOrder, vendors] = await Promise.all([
    prisma.product.findMany({
      where: { storeId, NOT: { status: "ARCHIVED" } },
      take: 300,
      select: {
        id: true,
        title: true,
        reviews: { where: { rating: { lte: 2 } }, select: { id: true } },
        variants: {
          select: {
            price: true,
            cost: true,
            supplierLinks: { select: { supplierName: true, supplier: true } },
            lineItems: {
              where: { order: { placedAt: { gte: since } } },
              select: { quantity: true, refundLines: { select: { quantity: true } } },
            },
          },
        },
      },
    }),
    prisma.order.findFirst({ where: { storeId }, orderBy: { placedAt: "desc" }, select: { currency: true } }),
    prisma.vendor.findMany({
      where: { storeId, archivedAt: null },
      orderBy: { name: "asc" },
      take: 200,
      select: {
        id: true,
        name: true,
        purchaseOrders: {
          orderBy: { orderedAt: "desc" },
          take: 100,
          select: { status: true, orderedAt: true, expectedAt: true, receivedAt: true, items: { select: { variantId: true, quantity: true, received: true, unitCost: true } } },
        },
      },
    }),
  ]);
  const now = new Date();
  const scores = vendors
    .map((v) => ({
      id: v.id,
      name: v.name,
      ...scoreSupplier(
        v.purchaseOrders.map((p) => ({ ...p, items: p.items.map((i) => ({ ...i, unitCost: i.unitCost.toNumber() })) })),
        now
      ),
    }))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

  const stats = products.map((p) => {
    const lines = p.variants.flatMap((v) => v.lineItems);
    // La variante con menos margen es la que se renegocia.
    const worst = p.variants
      .flatMap((v) => (v.price && v.cost ? [{ price: v.price.toNumber(), cost: v.cost.toNumber(), link: v.supplierLinks[0] }] : []))
      .sort((a, b) => (a.price - a.cost) / a.price - (b.price - b.cost) / b.price)[0];
    return {
      id: p.id,
      title: p.title,
      sold: lines.reduce((s, l) => s + l.quantity, 0),
      refunded: lines.reduce((s, l) => s + l.refundLines.reduce((n, r) => n + r.quantity, 0), 0),
      lowReviews: p.reviews.length,
      price: worst?.price ?? null,
      cost: worst?.cost ?? null,
      supplier: worst?.link ? worst.link.supplier.toUpperCase() : null,
    };
  });
  const quality = flagQuality(stats);
  const targets = negotiationTargets(stats.map((s) => ({ ...s, sold90: s.sold }))).slice(0, 10);
  const money = new Intl.NumberFormat((await getLocale()) === "en" ? "en-US" : "es-DO", {
    style: "currency",
    currency: latestOrder?.currency ?? "USD",
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={t("sup.eyebrow")} title={t("nav.quality")} subtitle={t("sup.subtitle")} />
      <section className={card}>
        <header className="border-b border-neutral-100 px-5 py-3">
          <p className={cardTitle}>{t("sup.qualityTitle")}</p>
        </header>
        {quality.length === 0 ? (
          <EmptyState title={t("sup.qualityClean")}>{t("sup.qualityNote")}</EmptyState>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {quality.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-3 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1 font-medium text-neutral-900">{r.title}</span>
                <span className="text-xs text-neutral-600">{t("sup.refunded", { count: r.refunded, sold: r.sold })}</span>
                <span className="text-xs text-neutral-600">{t("sup.lowReviews", { count: r.lowReviews })}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={card}>
        <header className="border-b border-neutral-100 px-5 py-3">
          <p className={cardTitle}>{t("sup.scoreTitle")}</p>
          <p className="mt-1 text-xs text-neutral-500">{t("sup.scoreNote")}</p>
        </header>
        {scores.length === 0 ? (
          <EmptyState title={t("sup.scoreEmpty")}>{t("sup.scoreEmptyBody")}</EmptyState>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {scores.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="w-12 font-mono text-lg font-semibold text-neutral-900">{s.score ?? "—"}</span>
                <span className="min-w-0 flex-1 font-medium text-neutral-900">{s.name}</span>
                <span className="text-xs text-neutral-600">
                  {s.score === null
                    ? t("sup.scoreNone")
                    : [
                        s.onTimePct !== null && t("sup.onTime", { pct: s.onTimePct }),
                        s.filledPct !== null && t("sup.filled", { pct: s.filledPct }),
                        s.priceChangePct !== null && t("sup.priceChange", { pct: `${s.priceChangePct > 0 ? "+" : ""}${s.priceChangePct}` }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={card}>
        <header className="border-b border-neutral-100 px-5 py-3">
          <p className={cardTitle}>{t("sup.negotiationTitle")}</p>
        </header>
        {targets.length === 0 ? (
          <EmptyState title={t("sup.negotiationClean")}>{t("sup.negotiationNote")}</EmptyState>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {targets.map((r) => (
              <li key={r.id} className="px-5 py-3">
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-neutral-900">
                    {r.title} <span className="text-xs font-normal text-neutral-500">{t("sup.margin", { margin: r.marginPct })}</span>
                  </summary>
                  <textarea
                    readOnly
                    aria-label={t("sup.negotiationTitle")}
                    value={negotiationDraft(r, money.format(r.cost), t)}
                    rows={8}
                    className="mt-2 w-full rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-800"
                  />
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
