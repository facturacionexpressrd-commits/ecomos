// Barra de estado arriba de cada módulo, con el estado REAL de la tienda: conexión de Shopify y
// permisos, campañas activas de Meta, decisiones esperando, incidencias en pedidos y el trabajo de
// las 7:00. Componente de servidor: consulta por su cuenta, siempre filtrando por la tienda.

import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { ACTIVE_META } from "@/lib/meta/status";
import { tickerItems, type TickerTone } from "@/lib/live-status";
import { getT } from "@/lib/i18n/server";

const DOT_TONE: Record<TickerTone, string> = {
  lime: "bg-lime-400",
  amber: "bg-amber-400",
  sky: "bg-sky-400",
  pink: "bg-pink-400",
  red: "bg-red-400",
};

export async function LiveTicker({ storeId: requestedStoreId }: { storeId?: string }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const grants = await loadStoreAccessGrants(user.id);
  const storeId =
    requestedStoreId && grants.some((g) => g.storeId === requestedStoreId) ? requestedStoreId : grants[0]?.storeId;
  if (!storeId || !hasCapability(grants, storeId, CAPABILITIES.storeRead)) return null;

  const since48h = new Date();
  since48h.setUTCHours(since48h.getUTCHours() - 48);

  const [store, metaAccounts, activeCampaigns, pendingApprovals, openExceptions, lastNightly, denied] = await Promise.all([
    prisma.store.findUnique({ where: { id: storeId }, select: { status: true } }),
    prisma.metaAccount.count({ where: { storeId, ...ACTIVE_META } }),
    prisma.metaCampaign.count({ where: { storeId, status: "ACTIVE" } }),
    prisma.approvalAction.count({ where: { storeId, status: "pending" } }),
    prisma.fulfillmentException.count({ where: { isResolved: false, supplierOrder: { storeId } } }),
    prisma.auditLog.findFirst({
      where: { storeId, action: "nightly.completed" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, metadata: true },
    }),
    prisma.auditLog.count({ where: { storeId, action: "shopify.access_denied", createdAt: { gte: since48h } } }),
  ]);

  const runMeta = (lastNightly?.metadata ?? {}) as { storeOk?: unknown; jobFailed?: unknown };
  const items = tickerItems({
    shopifyStatus: (store?.status as "connected" | "error" | "pending" | "disconnected" | undefined) ?? null,
    metaConnected: metaAccounts > 0,
    activeCampaigns,
    pendingApprovals,
    openExceptions,
    nightly: lastNightly
      ? {
          hoursAgo: Math.floor((new Date().getTime() - lastNightly.createdAt.getTime()) / 3_600_000),
          ok: runMeta.storeOk === true && runMeta.jobFailed === false,
        }
      : null,
    missingPermissions: denied > 0,
  }, await getT());

  return (
    <div className="flex items-center gap-5 overflow-x-auto rounded-xl bg-neutral-950 px-4 py-2 text-[11px] text-neutral-300">
      {items.map((d) => (
        <span key={d.label} className="flex shrink-0 items-center gap-1.5">
          <span className={`h-1.5 w-1.5 rounded-full ${DOT_TONE[d.tone]}`} />
          {d.label}
        </span>
      ))}
    </div>
  );
}
