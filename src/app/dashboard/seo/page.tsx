import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { getT } from "@/lib/i18n/server";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { checkSeo, checkUx, splitStorewide, unsyncedCount } from "@/lib/storefront/checks";

// SEO Agent y UX Agent: qué corregir en la ficha de cada producto activo. Solo lee.

export default async function StorefrontPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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

  const rows = await prisma.product.findMany({
    where: { storeId, NOT: { status: "ARCHIVED" } },
    take: 300,
    select: { id: true, title: true, status: true, raw: true, variants: { select: { title: true } } },
  });
  const products = rows.map((p) => ({ ...p, variantTitles: p.variants.map((v) => v.title) }));
  const unsynced = unsyncedCount(products);
  const checked = products.filter((p) => (p.status ?? "").toUpperCase() === "ACTIVE").length - unsynced;
  const seo = splitStorewide(checkSeo(products), checked);
  const ux = splitStorewide(checkUx(products), checked);
  const q = `?store=${storeId}`;

  const sections = [
    {
      key: "seo",
      title: t("seo.seoTitle"),
      storewide: seo.storewide.map((c) => t(`seo.rule.${c}`)),
      items: seo.items.map((r) => ({ ...r, notes: r.codes.map((c) => t(`seo.rule.${c}`)), suggestion: r.suggestedDescription })),
    },
    {
      key: "ux",
      title: t("seo.uxTitle"),
      storewide: ux.storewide.map((c) => t(`seo.rule.${c}`)),
      items: ux.items.map((r) => ({ ...r, notes: r.codes.map((c) => t(`seo.rule.${c}`)), suggestion: null })),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={t("seo.eyebrow")} title={t("nav.seo")} subtitle={t("seo.subtitle")} />
      {unsynced > 0 && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-xs text-amber-800">
          {t("seo.unsynced", { count: unsynced })}
        </p>
      )}
      {sections.map((s) => (
        <section key={s.key} className="rounded-2xl border border-neutral-200 bg-white">
          <header className="border-b border-neutral-100 px-5 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
              {s.title} · {s.items.length + s.storewide.length}
            </p>
          </header>
          {s.storewide.length > 0 && (
            <div className="border-b border-neutral-100 bg-amber-50 px-5 py-3 text-xs text-amber-800">
              <p className="font-semibold">{t("seo.storewide", { count: checked })}</p>
              {s.storewide.map((n) => (
                <p key={n}>{n}</p>
              ))}
            </div>
          )}
          {s.items.length === 0 && s.storewide.length > 0 ? null : s.items.length === 0 ? (
            <EmptyState title={t(checked > 0 ? "seo.clean" : "seo.nothingChecked")}>{t("seo.cleanBody")}</EmptyState>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {s.items.map((r) => (
                <li key={r.id} className="px-5 py-3">
                  <Link href={`/dashboard/products/${r.id}${q}`} className="text-sm font-medium text-neutral-900 hover:underline">
                    {r.title}
                  </Link>
                  {r.notes.map((n) => (
                    <p key={n} className="text-xs text-neutral-600">
                      {n}
                    </p>
                  ))}
                  {r.suggestion && (
                    <p className="mt-1 rounded-lg bg-neutral-50 p-2 text-xs text-neutral-800">
                      <span className="font-semibold">{t("seo.suggestion")}: </span>
                      {r.suggestion}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
