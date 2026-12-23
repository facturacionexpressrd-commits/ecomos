import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { getLocale, getT } from "@/lib/i18n/server";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { buildOffers, MIN_MARGIN_PCT } from "@/lib/offers/bundles";

// Offer Builder Agent: combos con margen protegido. Propone; crear la oferta se hace en Shopify.

export default async function OffersPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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

  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 90);
  const [products, orders, latestOrder] = await Promise.all([
    prisma.product.findMany({
      where: { storeId, status: "ACTIVE" },
      take: 300,
      select: {
        id: true,
        title: true,
        variants: { select: { price: true, cost: true, inventoryLevels: { select: { available: true } } } },
      },
    }),
    prisma.order.findMany({
      where: { storeId, placedAt: { gte: since } },
      orderBy: { placedAt: "desc" },
      take: 1000,
      select: { lineItems: { select: { variant: { select: { productId: true } } } } },
    }),
    prisma.order.findFirst({ where: { storeId }, orderBy: { placedAt: "desc" }, select: { currency: true } }),
  ]);

  const offers = buildOffers(
    products.map((p) => ({
      id: p.id,
      title: p.title,
      variants: p.variants.map((v) => ({
        price: v.price?.toNumber() ?? null,
        cost: v.cost?.toNumber() ?? null,
        available: v.inventoryLevels.length ? v.inventoryLevels.reduce((s, l) => s + l.available, 0) : null,
      })),
    })),
    orders.map((o) => o.lineItems.flatMap((l) => (l.variant ? [l.variant.productId] : []))),
  );
  const money = new Intl.NumberFormat((await getLocale()) === "en" ? "en-US" : "es-DO", {
    style: "currency",
    currency: latestOrder?.currency ?? "USD",
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={t("offers.eyebrow")} title={t("nav.offers")} subtitle={t("offers.subtitle", { margin: MIN_MARGIN_PCT })} />
      {offers.length === 0 ? (
        <section className="rounded-2xl border border-neutral-200 bg-white">
          <EmptyState title={t("offers.emptyTitle")}>{t("offers.emptyBody", { margin: MIN_MARGIN_PCT })}</EmptyState>
        </section>
      ) : (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {offers.map((o) => (
            <li key={o.items.join("+")} className="rounded-2xl border border-neutral-200 bg-white p-5">
              <p className="text-sm font-medium text-neutral-900">{o.items[0]}</p>
              <p className="text-sm font-medium text-neutral-900">+ {o.items[1]}</p>
              <p className="mt-2 font-mono text-lg font-semibold text-neutral-900">
                {money.format(o.offerPrice)}{" "}
                <span className="text-xs font-normal text-neutral-400 line-through">{money.format(o.regularPrice)}</span>
              </p>
              <p className="text-xs text-neutral-600">{t("offers.terms", { discount: o.discountPct, margin: o.marginPct })}</p>
              <p className="mt-1 text-[11px] text-neutral-400">
                {o.basis === "bought_together" ? t("offers.boughtTogether", { count: o.timesBought }) : t("offers.fromCatalog")}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
