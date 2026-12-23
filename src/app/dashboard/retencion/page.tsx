import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { getT } from "@/lib/i18n/server";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { segmentCustomers } from "@/lib/retention/segments";

// Retention Agent: clientes para volver a escribir, con un borrador. No envía nada.
const card = "rounded-2xl border border-neutral-200 bg-white";
const cardTitle = "text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500";

export default async function RetentionPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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

  const [customers, store] = await Promise.all([
    prisma.customer.findMany({
      where: { storeId, email: { not: null }, orders: { some: {} } },
      take: 1000,
      select: { id: true, name: true, email: true, orders: { select: { placedAt: true } } },
    }),
    prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { name: true } }),
  ]);
  const rows = segmentCustomers(
    customers.map((c) => ({ id: c.id, name: c.name, email: c.email, orderDates: c.orders.map((o) => o.placedAt) })),
    new Date(),
  );
  const segments = (["at_risk", "new", "lapsed"] as const).map((key) => ({ key, items: rows.filter((r) => r.segment === key) }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={t("retention.eyebrow")} title={t("nav.retention")} subtitle={t("retention.subtitle")} />
      {rows.length === 0 ? (
        <section className={card}>
          <EmptyState title={t("retention.emptyTitle")}>{t("retention.emptyBody")}</EmptyState>
        </section>
      ) : (
        segments
          .filter((s) => s.items.length > 0)
          .map((s) => (
            <section key={s.key} className={`${card} p-5`}>
              <p className={cardTitle}>
                {t(`retention.${s.key}`)} · {s.items.length}
              </p>
              <textarea
                readOnly
                aria-label={t("retention.draft")}
                value={t(`retention.draft.${s.key}`, { store: store.name })}
                rows={5}
                className="mt-3 w-full rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-800"
              />
              <ul className="mt-3 divide-y divide-neutral-100">
                {s.items.slice(0, 50).map((r) => (
                  <li key={r.id} className="flex flex-wrap gap-3 py-2 text-xs text-neutral-600">
                    <span className="min-w-0 flex-1 text-neutral-900">{r.name ?? r.email}</span>
                    <span>{r.email}</span>
                    <span>{t("retention.history", { orders: r.orders, days: r.daysSince })}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))
      )}
    </div>
  );
}
