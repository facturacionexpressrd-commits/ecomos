import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { getT } from "@/lib/i18n/server";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { forecastDemand, variantsRunningOut } from "@/lib/demand/forecast";

// Demand Agent: qué se está vendiendo y qué se va a agotar.
const card = "rounded-2xl border border-neutral-200 bg-white";

export default async function DemandPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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

  const now = new Date().getTime();
  const d30 = new Date(now - 30 * 86_400_000);
  const d60 = new Date(now - 60 * 86_400_000);
  const [products, lines] = await Promise.all([
    prisma.product.findMany({
      where: { storeId, NOT: { status: "ARCHIVED" } },
      take: 300,
      select: { id: true, title: true, variants: { select: { id: true, title: true, inventoryLevels: { select: { available: true } } } } },
    }),
    prisma.orderLineItem.findMany({
      where: { storeId, variantId: { not: null }, order: { placedAt: { gte: d60 } } },
      select: { variantId: true, quantity: true, order: { select: { placedAt: true } } },
    }),
  ]);

  const rows = forecastDemand(
    products.map((p) => {
      const ids = new Set(p.variants.map((v) => v.id));
      const own = lines.filter((l) => ids.has(l.variantId!));
      const levels = p.variants.flatMap((v) => v.inventoryLevels);
      return {
        id: p.id,
        title: p.title,
        stock: levels.length ? levels.reduce((s, l) => s + l.available, 0) : null,
        units30: own.filter((l) => l.order.placedAt >= d30).reduce((s, l) => s + l.quantity, 0),
        unitsPrev30: own.filter((l) => l.order.placedAt < d30).reduce((s, l) => s + l.quantity, 0),
      };
    }),
  );

  const alerts = new Map(
    products.map((p) => [
      p.id,
      p.variants.length < 2
        ? []
        : variantsRunningOut(
            p.variants.map((v) => ({
              title: v.title ?? "—",
              stock: v.inventoryLevels.length ? v.inventoryLevels.reduce((s, l) => s + l.available, 0) : null,
              units30: lines.filter((l) => l.variantId === v.id && l.order.placedAt >= d30).reduce((s, l) => s + l.quantity, 0),
            }))
          ),
    ])
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={t("demand.eyebrow")} title={t("nav.demand")} subtitle={t("demand.subtitle")} />
      <section className={card}>
        {rows.length === 0 ? (
          <EmptyState title={t("demand.emptyTitle")}>{t("demand.emptyBody")}</EmptyState>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1 font-medium text-neutral-900">{r.title}</span>
                <span className="text-xs text-neutral-600">{t("demand.sold", { count: r.units30 })}</span>
                {r.changePct !== null && (
                  <span className={`text-xs ${r.changePct < 0 ? "text-red-600" : "text-emerald-700"}`}>
                    {r.changePct > 0 ? "+" : ""}
                    {r.changePct}%
                  </span>
                )}
                <span className={`rounded-full px-2 py-0.5 text-[11px] ${r.restock ? "bg-red-50 font-semibold text-red-700" : "bg-neutral-100 text-neutral-600"}`}>
                  {r.daysLeft === null ? t("demand.noEstimate") : t("demand.daysLeft", { count: r.daysLeft })}
                </span>
                {(alerts.get(r.id) ?? []).length > 0 && (
                  <p className="w-full text-xs text-amber-700">
                    {t("demand.sizes")}{" "}
                    {alerts
                      .get(r.id)!
                      .map((a) => `${a.title} (${a.daysLeft === 0 ? t("demand.out") : t("demand.days", { count: a.daysLeft })})`)
                      .join(" · ")}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
