import { prisma } from "@/lib/db";

// Ver src/lib/finance/ad-spend.ts: Meta (MetaSpendDaily) + otros canales (AdSpendDaily) por día.

type Window = { gte: Date; lt?: Date };
type SpendRow = { date: Date; spend: { toNumber(): number }; channel: string };

export async function loadAdSpend(storeId: string, window: Window): Promise<SpendRow[]> {
  const date = { gte: window.gte, ...(window.lt ? { lt: window.lt } : {}) };
  const [meta, other] = await Promise.all([
    prisma.metaSpendDaily.findMany({ where: { storeId, date }, select: { date: true, spend: true } }),
    prisma.adSpendDaily.findMany({ where: { storeId, date }, select: { date: true, spend: true, channel: true } }),
  ]);
  return [...meta.map((m) => ({ ...m, channel: "meta" })), ...other];
}
