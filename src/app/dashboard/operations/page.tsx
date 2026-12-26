import { redirect } from "next/navigation";
import Link from "next/link";
import { getLocale, getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { LiveTicker } from "@/components/orchestrator/LiveTicker";
import { buildDayEvents, isPaid, paymentLabel, startOfRdDay, supplierLabel, type DayEvent } from "@/lib/operations-day";
import { shipState } from "@/lib/purchasing/shipping";
import { CreditCard, Truck, ShieldAlert, MessageCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";

// Operaciones de hoy (módulo Operaciones: Order, Fulfillment, Tracking y Returns Agent) con datos
// reales: órdenes del día en hora de RD, envíos al proveedor, incidencias y la línea de tiempo.
// Si hoy no pasó nada, la línea de tiempo muestra los últimos 7 días.

const KIND_META: Record<DayEvent["kind"], { label: MessageKey; className: string; icon: LucideIcon }> = {
  order: { label: "ops.kindOrder", className: "bg-sky-100 text-sky-700", icon: CreditCard },
  supplier: { label: "ops.kindSupplier", className: "bg-violet-100 text-violet-700", icon: Truck },
  exception: { label: "ops.kindException", className: "bg-pink-100 text-pink-700", icon: ShieldAlert },
};
const STATUS_DOT: Record<DayEvent["status"], string> = {
  done: "bg-lime-400",
  running: "bg-amber-400",
  flagged: "bg-red-400",
};

export default async function OperationsPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const { store: requestedStoreId } = await searchParams;
  const t = await getT();
  const dateLocale = (await getLocale()) === "en" ? "en-US" : "es-DO";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const grants = await loadStoreAccessGrants(user.id);
  if (grants.length === 0) redirect("/dashboard");

  const storeId =
    requestedStoreId && grants.some((g) => g.storeId === requestedStoreId) ? requestedStoreId : grants[0].storeId;
  if (!hasCapability(grants, storeId, CAPABILITIES.ordersRead)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
        {t("ops.noAccess")}
      </div>
    );
  }

  const now = new Date();
  const today = startOfRdDay(now);
  const weekAgo = new Date(today);
  weekAgo.setUTCDate(weekAgo.getUTCDate() - 7);

  const [todayOrders, todaySupplier, openExceptions, recentOrders, weekOrders, weekSupplier, weekExceptions, store] =
    await Promise.all([
      prisma.order.findMany({
        where: { storeId, placedAt: { gte: today } },
        select: { financialStatus: true },
      }),
      prisma.supplierOrder.count({ where: { storeId, createdAt: { gte: today } } }),
      prisma.fulfillmentException.count({ where: { isResolved: false, supplierOrder: { storeId } } }),
      prisma.order.findMany({
        where: { storeId },
        orderBy: { placedAt: "desc" },
        take: 10,
        select: {
          id: true,
          name: true,
          placedAt: true,
          totalPrice: true,
          currency: true,
          financialStatus: true,
          raw: true,
          dispatch: { select: { id: true } },
          supplierOrders: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, supplier: true } },
          _count: { select: { lineItems: true } },
        },
      }),
      prisma.order.findMany({
        where: { storeId, placedAt: { gte: weekAgo } },
        orderBy: { placedAt: "desc" },
        take: 40,
        select: { name: true, placedAt: true, totalPrice: true, currency: true, financialStatus: true },
      }),
      prisma.supplierOrder.findMany({
        where: { storeId, createdAt: { gte: weekAgo } },
        orderBy: { createdAt: "desc" },
        take: 40,
        select: { supplier: true, status: true, createdAt: true, submittedAt: true, order: { select: { name: true } } },
      }),
      prisma.fulfillmentException.findMany({
        where: { supplierOrder: { storeId }, createdAt: { gte: weekAgo } },
        orderBy: { createdAt: "desc" },
        take: 40,
        select: {
          exceptionType: true,
          description: true,
          createdAt: true,
          isResolved: true,
          supplierOrder: { select: { order: { select: { name: true } } } },
        },
      }),
      prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { name: true } }),
    ]);

  const money = (n: number, currency: string) =>
    new Intl.NumberFormat(dateLocale, { style: "currency", currency, maximumFractionDigits: 0 }).format(n);

  const events = buildDayEvents({
    orders: weekOrders.map((o) => ({
      name: o.name,
      placedAt: o.placedAt,
      total: money(o.totalPrice.toNumber(), o.currency),
      financialStatus: o.financialStatus,
    })),
    supplierOrders: weekSupplier.map((s) => ({
      orderName: s.order.name,
      supplier: s.supplier,
      status: s.status,
      at: s.submittedAt ?? s.createdAt,
    })),
    exceptions: weekExceptions.map((e) => ({
      orderName: e.supplierOrder.order.name,
      type: e.exceptionType,
      description: e.description,
      at: e.createdAt,
      resolved: e.isResolved,
    })),
  }, t);
  const todayEvents = events.filter((e) => e.at >= today);
  const timeline = (todayEvents.length > 0 ? todayEvents : events).slice(0, 20);
  const showingWeek = todayEvents.length === 0 && events.length > 0;

  const paidToday = todayOrders.filter((o) => isPaid(o.financialStatus)).length;
  const kpis = [
    { label: t("ops.ordersToday"), value: todayOrders.length, sub: t("ops.sinceMidnight") },
    { label: t("ops.paid"), value: paidToday, sub: todayOrders.length ? t("ops.unpaid", { count: todayOrders.length - paidToday }) : "—" },
    { label: t("ops.sentToSupplier"), value: todaySupplier, sub: t("ops.today") },
    { label: t("ops.openIssues"), value: openExceptions, sub: openExceptions ? t("ops.needsAttention") : t("ops.allClear"), alert: openExceptions > 0 },
  ];

  const fmtTime = new Intl.DateTimeFormat(dateLocale, { timeZone: "America/Santo_Domingo", hour: "2-digit", minute: "2-digit", hour12: false });
  const fmtDay = new Intl.DateTimeFormat(dateLocale, { timeZone: "America/Santo_Domingo", weekday: "short", day: "numeric", month: "short" });
  const q = `?store=${storeId}`;

  return (
    <div className="flex flex-col gap-6">
      <LiveTicker storeId={storeId} />

      <PageHeader
        eyebrow={t("ops.eyebrow", { store: store.name })}
        title={t("ops.title")}
        subtitle={t("ops.subtitle")}
        action={
          <Link href={`/dashboard/orders${q}`} className="rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white">
            {t("ops.viewAll")}
          </Link>
        }
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-2xl border border-neutral-200 bg-white p-4">
            <p className={`font-mono text-2xl font-semibold ${k.alert ? "text-red-600" : "text-neutral-900"}`}>{k.value}</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.12em] text-neutral-500">{k.label}</p>
            <p className="text-[11px] text-neutral-400">{k.sub}</p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="rounded-2xl border border-neutral-200 bg-white">
          <header className="flex items-center justify-between border-b border-neutral-100 px-5 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
              {showingWeek ? t("ops.timelineWeek") : t("ops.timelineToday")}
            </p>
            {showingWeek && <span className="text-[11px] text-neutral-400">{t("ops.quietToday")}</span>}
          </header>
          {timeline.length === 0 ? (
            <p className="px-5 py-10 text-center text-xs text-neutral-400">
              {t("ops.timelineEmpty")}
            </p>
          ) : (
            <ol className="divide-y divide-neutral-100">
              {timeline.map((e, i) => {
                const meta = KIND_META[e.kind];
                const Icon = meta.icon;
                return (
                  <li key={`${e.kind}-${e.at.getTime()}-${i}`} className="flex items-start gap-3 px-5 py-2.5">
                    <span className="mt-1 w-20 shrink-0 font-mono text-[10px] text-neutral-400">
                      {showingWeek ? `${fmtDay.format(e.at)} ` : ""}
                      {fmtTime.format(e.at)}
                    </span>
                    <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[e.status]}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-neutral-900">{e.title}</p>
                      <p className="truncate text-xs text-neutral-500">{e.detail}</p>
                    </div>
                    <span className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.className}`}>
                      <Icon size={10} /> {t(meta.label)}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <div className="flex flex-col gap-6">
          <section className="rounded-2xl border border-neutral-200 bg-white">
            <header className="flex items-center justify-between border-b border-neutral-100 px-5 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{t("ops.latestOrders")}</p>
              {openExceptions > 0 && (
                <Link href={`/dashboard/exceptions${q}`} className="text-[11px] font-medium text-red-600 hover:underline">
                  {t("ops.issuesLink", { count: openExceptions })}
                </Link>
              )}
            </header>
            {recentOrders.length === 0 ? (
              <EmptyState title={t("ops.noOrdersTitle")}>
                {t("ops.noOrdersBody")}
              </EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-[0.12em] text-neutral-400">
                      <th className="px-5 py-2 font-medium">{t("ops.colOrder")}</th>
                      <th className="px-3 py-2 font-medium">{t("ops.colWhen")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("ops.colTotal")}</th>
                      <th className="px-3 py-2 font-medium">{t("ops.colPayment")}</th>
                      <th className="px-5 py-2 font-medium">{t("ops.colSupplier")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {recentOrders.map((o) => {
                      const supplier = o.supplierOrders[0];
                      return (
                        <tr key={o.id}>
                          <td className="px-5 py-2 font-medium text-neutral-900">
                            {o.name}
                            <span className="ml-1 text-[10px] text-neutral-400">{t("ops.items", { count: o._count.lineItems })}</span>
                          </td>
                          <td className="px-3 py-2 text-xs text-neutral-500">{fmtDay.format(o.placedAt)}</td>
                          <td className="px-3 py-2 text-right font-mono text-neutral-800">{money(o.totalPrice.toNumber(), o.currency)}</td>
                          <td className="px-3 py-2 text-xs">
                            <span className={isPaid(o.financialStatus) ? "text-emerald-700" : "text-amber-700"}>
                              {paymentLabel(o.financialStatus, t)}
                            </span>
                          </td>
                          <td className="px-5 py-2 text-xs text-neutral-500">
                            {supplier ? `${supplier.supplier.toUpperCase()} · ${supplierLabel(supplier.status, t)}` : t(`buy.ship.${shipState({ raw: o.raw, financialStatus: o.financialStatus, dispatched: !!o.dispatch })}`)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-dashed border-neutral-300 bg-white p-5">
            <div className="flex items-center gap-2">
              <MessageCircle size={14} className="text-neutral-400" />
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{t("ops.support")}</p>
            </div>
            <p className="mt-2 text-xs text-neutral-500">
              {t("ops.supportBody")}
            </p>
            <Link href={`/dashboard/soporte${q}`} className="mt-2 inline-block text-xs font-medium text-neutral-900 hover:underline">
              {t("ops.openInbox")}
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}
