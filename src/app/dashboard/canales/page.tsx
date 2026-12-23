import { redirect } from "next/navigation";
import { getT, getLocale } from "@/lib/i18n/server";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader } from "@/components/dashboard/ui/PageHeader";
import { SpendForms, DeleteSpendButton } from "@/components/channels/SpendForms";
import { loadAdSpend } from "@/lib/finance/load-ad-spend";
import { spendByChannel, CHANNEL_LABEL } from "@/lib/finance/ad-spend";

// Canales de pauta: Meta llega sola (sincronización); TikTok y Google se cargan a mano o por CSV
// hasta que existan conexiones por API. Todo entra al P&L, al brief de la mañana y a Finanzas.
// MER = ventas de Shopify ÷ pauta total: la única medida que no depende de lo que diga cada plataforma.

const toNum = (d: { toNumber: () => number } | null | undefined) => (d ? d.toNumber() : 0);

export default async function ChannelsPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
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
    return <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">{t("common.noStoreAccess")}</div>;
  }
  const canManage = hasCapability(grants, storeId, CAPABILITIES.campaignsManage);

  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const since30 = new Date(todayStart);
  since30.setUTCDate(since30.getUTCDate() - 30);
  const since7 = new Date(todayStart);
  since7.setUTCDate(since7.getUTCDate() - 7);

  const [spend30, metrics30, recent, platformRevenue, latestOrder] = await Promise.all([
    loadAdSpend(storeId, { gte: since30, lt: todayStart }),
    prisma.dailyFinancialMetric.findMany({ where: { storeId, date: { gte: since30, lt: todayStart } }, select: { date: true, grossRevenue: true } }),
    prisma.adSpendDaily.findMany({
      where: { storeId },
      orderBy: { date: "desc" },
      take: 30,
      select: { id: true, channel: true, date: true, spend: true, conversions: true, revenue: true, source: true },
    }),
    prisma.adSpendDaily.groupBy({ by: ["channel"], where: { storeId, date: { gte: since30, lt: todayStart } }, _sum: { revenue: true, spend: true } }),
    prisma.order.findFirst({ where: { storeId }, orderBy: { placedAt: "desc" }, select: { currency: true } }),
  ]);
  const currency = latestOrder?.currency ?? "USD";
  const fmt = (n: number) => new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(n);

  const rows30 = spend30.map((s) => ({ channel: s.channel, spend: toNum(s.spend), date: s.date }));
  const by30 = spendByChannel(rows30);
  const by7 = spendByChannel(rows30.filter((r) => r.date >= since7));
  const total30 = by30.reduce((s, c) => s + c.spend, 0);
  const revenue30 = metrics30.reduce((s, m) => s + toNum(m.grossRevenue), 0);
  const mer = total30 > 0 && revenue30 > 0 ? revenue30 / total30 : null;
  const roas = new Map(platformRevenue.map((p) => [p.channel, p._sum.revenue && p._sum.spend && toNum(p._sum.spend) > 0 ? toNum(p._sum.revenue) / toNum(p._sum.spend) : null]));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Marketing"
        title={t("channels.title")}
        subtitle={t("channels.subtitle")}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">{t("channels.total30")}</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-neutral-900">{fmt(total30)}</p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">{t("channels.sales30")}</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-neutral-900">{fmt(revenue30)}</p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">{t("channels.mer")}</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-neutral-900">{mer !== null ? `${mer.toFixed(2)}x` : "—"}</p>
          <p className="text-[11px] text-neutral-500">{t("channels.merNote")}</p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="p-3">{t("channels.channel")}</th>
              <th className="p-3">{t("channels.d7")}</th>
              <th className="p-3">{t("channels.d30")}</th>
              <th className="p-3">{t("channels.share")}</th>
              <th className="p-3">{t("channels.roas")}</th>
            </tr>
          </thead>
          <tbody>
            {by30.length === 0 && (
              <tr>
                <td colSpan={5} className="p-3 text-neutral-600">{t("channels.empty")}</td>
              </tr>
            )}
            {by30.map((c) => {
              const r = c.channel === "meta" ? null : roas.get(c.channel);
              return (
                <tr key={c.channel} className="border-t border-neutral-100">
                  <td className="p-3 font-medium text-neutral-900">{c.channel === "otro" ? t("channels.other") : (CHANNEL_LABEL[c.channel] ?? c.channel)}</td>
                  <td className="p-3 font-mono">{fmt(by7.find((x) => x.channel === c.channel)?.spend ?? 0)}</td>
                  <td className="p-3 font-mono">{fmt(c.spend)}</td>
                  <td className="p-3">{total30 > 0 ? Math.round((c.spend / total30) * 100) : 0}%</td>
                  <td className="p-3 text-neutral-600">
                    {c.channel === "meta" ? <Link href={`/dashboard/meta/campaigns?store=${storeId}`} className="underline">{t("channels.viewCampaigns")}</Link> : r ? `${r.toFixed(2)}x` : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {canManage ? <SpendForms storeId={storeId} /> : <p className="text-sm text-neutral-600">{t("channels.needPermission")}</p>}

      {recent.length > 0 && (
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="mb-2 text-sm font-medium text-neutral-900">{t("channels.recent")}</p>
          <ul className="divide-y divide-neutral-100 text-sm">
            {recent.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                <span className="text-neutral-700">
                  {r.date.toISOString().slice(0, 10)} · {r.channel === "otro" ? t("channels.other") : (CHANNEL_LABEL[r.channel] ?? r.channel)} · <span className="font-mono">{fmt(toNum(r.spend))}</span>
                  {r.conversions !== null ? ` · ${t("channels.purchases", { count: r.conversions })}` : ""}
                  <span className="text-neutral-400"> · {r.source === "csv" ? "CSV" : t("channels.manual")}</span>
                </span>
                {canManage && <DeleteSpendButton storeId={storeId} id={r.id} />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
