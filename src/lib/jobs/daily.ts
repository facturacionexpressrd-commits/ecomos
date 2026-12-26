import { prisma } from "@/lib/db";
import { getStoreAccessToken, migrateLegacyToken } from "@/lib/shopify/token";
import { enqueueSyncStore } from "@/lib/jobs/boss";
import { drainAndContinue, handOffDrain } from "@/lib/jobs/drain";
import { verifyOrders } from "@/lib/shopify/verify-orders";
import { registerWebhooks } from "@/lib/shopify/webhooks";
import { syncAllMetaAccounts } from "@/lib/meta/sync";
import { generateApprovalRecommendations } from "@/lib/approval/recommender";
import { reportError } from "@/lib/alerts";
import { refreshAllCjLinks, syncCjOrders } from "@/lib/suppliers/cj-service";
import { sendDailyBriefs } from "@/lib/brief/send";
import { rollupOrderDays } from "@/lib/finance/order-days";
import { runAnomalyChecks } from "@/lib/intelligence/run";
import { runSpendGuard } from "@/lib/risk/run";
import { nightlyMeta } from "@/lib/jobs/nightly-status";

const attempt = async <T>(fn: () => Promise<T>) => {
  try {
    return { ok: true as const, value: await fn() };
  } catch (err) {
    await reportError(err, { where: "nightly job" });
    return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
  }
};

/**
 * The nightly safety net. Live updates come from webhooks; this re-syncs every connected store in
 * case any were missed, re-checks the webhook subscriptions, drains the queue, then pulls Meta
 * spend (which also rolls up profit). Each step is isolated so one failure never skips the rest.
 */
export async function runDaily() {
  const stores = await prisma.store.findMany({
    where: { accessTokenEncrypted: { not: null } },
    select: { id: true, organizationId: true, shopDomain: true, accessTokenEncrypted: true },
  });

  const shopify: {
    shop: string;
    tokenMigration: { ok: boolean };
    webhooks: { ok: boolean };
    sync: boolean;
  }[] = [];
  for (const store of stores) {
    // Antes de usar el token. Si falla, se reporta y la tienda sigue con el permanente.
    const tokenMigration = await attempt(() => migrateLegacyToken(store.id));
    const webhooks = await attempt(async () => registerWebhooks(store.shopDomain, await getStoreAccessToken(store.id)));
    const sync = await attempt(() => enqueueSyncStore({ storeId: store.id }));
    shopify.push({ shop: store.shopDomain, tokenMigration, webhooks, sync: sync.ok });
  }

  const drain = await attempt(drainAndContinue);
  // After the Shopify drain, so newly synced orders' CJ status is pulled in the same run.
  const cjOrders = await attempt(syncCjOrders);
  const cjLinks = await attempt(refreshAllCjLinks);
  const meta = await attempt(syncAllMetaAccounts);
  // Runs after the Meta sync above so recommendations are based on today's spend data.
  const recommendations = await attempt(generateApprovalRecommendations);

  // ¿Están todas las órdenes? Si falta alguna se vuelve a pedir todo, en otra función con su propio tiempo.
  const ordersChecks = [];
  for (const store of stores) ordersChecks.push(await attempt(() => verifyOrders(store)));
  if (ordersChecks.some((c) => c.ok && c.value.refetch)) await attempt(handOffDrain);

  // Cierre diario de utilidad para cada día con órdenes (últimos 14 días), haya o no pauta en Meta.
  // Una tienda que falla no detiene a las demás; los días con error quedan en el resultado.
  const profitDays = await attempt(async () => {
    const out: { storeId: string; written: number; errors: string[] }[] = [];
    for (const store of stores) {
      out.push({ storeId: store.id, ...(await rollupOrderDays(store.id, new Date())) });
    }
    return out;
  });

  // Alertas del día (caída de ventas, devoluciones, pauta disparada o sin ventas), con los días ya cerrados.
  const anomalies = await attempt(() =>
    runAnomalyChecks(
      stores.map((store) => ({ id: store.id, organizationId: store.organizationId })),
      new Date()
    )
  );

  // Spend Guard: límite diario de pauta (alerta + propuestas de recorte para aprobar).
  const spendGuard = await attempt(() => runSpendGuard(new Date()));

  const failed =
    shopify.some((s) => !s.webhooks.ok || !s.sync) ||
    !drain.ok ||
    drain.value.failed > 0 ||
    !meta.ok ||
    !cjOrders.ok ||
    cjOrders.value.failed > 0 ||
    !recommendations.ok ||
    !profitDays.ok ||
    profitDays.value.some((s) => s.errors.length > 0) ||
    !anomalies.ok ||
    !spendGuard.ok;
  // Una fila por tienda en AuditLog: es lo que El Cerebro y Actividad leen para saber cuándo corrió
  // el trabajo nocturno y si falló. Va después de todos los pasos (para contar sus fallas) y antes
  // del brief (que la lee). Un token que no se pudo renovar se marca en su tienda sin dar por
  // fallido el trabajo: la tienda sigue con el token permanente. Si escribirla falla, tampoco.
  await attempt(() =>
    prisma.auditLog.createMany({
      data: stores.map((store, i) => ({
        organizationId: store.organizationId,
        storeId: store.id,
        action: "nightly.completed",
        metadata: nightlyMeta(
          { tokenOk: shopify[i].tokenMigration.ok, webhooksOk: shopify[i].webhooks.ok, syncOk: shopify[i].sync },
          failed
        ),
      })),
    })
  );

  // Último paso: con todo sincronizado y las recomendaciones del día creadas, manda el brief.
  const briefs = await attempt(() => sendDailyBriefs(stores.map((store) => store.id), new Date()));

  // Individual CJ link failures are recorded on each link (shown on the product page), not as a job failure.
  return { failed, stores: stores.length, shopify, drain, ordersChecks, cjOrders, cjLinks, meta, recommendations, profitDays, anomalies, spendGuard, briefs };
}
