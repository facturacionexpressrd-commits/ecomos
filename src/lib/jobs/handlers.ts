import type { PgBoss, Job } from "pg-boss";
import { prisma } from "@/lib/db";
import { syncStoreDetailed, type SyncResource } from "@/lib/shopify/sync";
import { QUEUES, enqueueSyncStore, type SyncStoreJobData } from "@/lib/jobs/boss";

export async function handleSyncStore([job]: Job<SyncStoreJobData>[], deadline = Infinity) {
  const { storeId } = job.data;
  const startedAt = new Date();
  let complete: boolean;
  let denied: SyncResource[];
  try {
    ({ complete, denied } = await syncStoreDetailed(storeId, deadline));
  } catch (err) {
    await prisma.store.update({ where: { id: storeId }, data: { status: "error" } });
    throw err;
  }

  // Permisos que faltan: la tienda sigue conectada, pero queda constancia (una vez al día) en Actividad,
  // el brief y El Cerebro para que alguien apruebe el acceso en Shopify.
  if (denied.length > 0) await recordDeniedAccess(storeId, denied);

  // Out of time: progress is saved in the watermarks, so queue a follow-up that continues from there.
  // Webhooks stay "received" until a sync actually finishes.
  if (!complete) {
    await enqueueSyncStore({ storeId });
    return;
  }

  // A successful sync recovers a store an earlier failure flagged (never one that lost its token).
  await prisma.store.updateMany({
    where: { id: storeId, status: "error", accessTokenEncrypted: { not: null } },
    data: { status: "connected" },
  });
  // Every webhook received before this sync began is now reflected in the data.
  await prisma.webhookEvent.updateMany({
    where: { storeId, status: "received", receivedAt: { lte: startedAt } },
    data: { status: "processed", processedAt: new Date() },
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;

async function recordDeniedAccess(storeId: string, denied: SyncResource[]) {
  const since = new Date();
  since.setTime(since.getTime() - DAY_MS);
  const recent = await prisma.auditLog.count({
    where: { storeId, action: "shopify.access_denied", createdAt: { gte: since } },
  });
  if (recent > 0) return;
  const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { organizationId: true } });
  await prisma.auditLog.create({
    data: { organizationId: store.organizationId, storeId, action: "shopify.access_denied", metadata: { resources: denied } },
  });
}

export async function registerWorkers(boss: PgBoss) {
  // The long-running worker has no function timeout, so no deadline.
  await boss.work<SyncStoreJobData>(QUEUES.syncStore, (jobs) => handleSyncStore(jobs));
}
