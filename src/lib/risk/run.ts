// Spend Guard nocturno. Para cada tienda con límite diario de pauta:
//  1. Si ayer el gasto de Meta pasó el límite, deja una alerta (anomaly.detected, tipo over_cap).
//  2. Si los presupuestos diarios activos suman más que el límite, propone bajarlos en proporción
//     como aprobaciones budget_update. Nada se recorta hasta que una persona aprueba.

import { prisma } from "@/lib/db";
import { reportError } from "@/lib/alerts";
import { notifyApprovers } from "@/lib/approval/recommender";
import { proposeCuts, type CampaignBudget } from "./spend-cap";

export async function runSpendGuard(now: Date) {
  const stores = await prisma.store.findMany({
    where: { dailyAdSpendCap: { not: null } },
    select: { id: true, organizationId: true, dailyAdSpendCap: true },
  });
  let alerts = 0;
  let proposals = 0;
  for (const store of stores) {
    try {
      const r = await guardStore(store.id, store.organizationId, store.dailyAdSpendCap!.toNumber(), now);
      alerts += r.alert ? 1 : 0;
      proposals += r.proposals;
    } catch (err) {
      await reportError(err, { where: "runSpendGuard", storeId: store.id });
    }
  }
  return { stores: stores.length, alerts, proposals };
}

async function guardStore(storeId: string, organizationId: string, cap: number, now: Date) {
  const todayStart = new Date(now);
  todayStart.setUTCHours(0, 0, 0, 0);
  const yesterday = new Date(todayStart);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yKey = yesterday.toISOString().slice(0, 10);
  const fmt = (n: number) => `$${n.toFixed(2)}`;

  // 1) Gasto de ayer contra el límite.
  const spendRows = await prisma.metaSpendDaily.findMany({
    where: { storeId, date: { gte: yesterday, lt: todayStart } },
    select: { spend: true },
  });
  const spent = spendRows.reduce((s, r) => s + r.spend.toNumber(), 0);
  let alert = false;
  if (spent > cap) {
    const since = new Date(now.getTime() - 20 * 3_600_000);
    const already = await prisma.auditLog.count({
      where: { storeId, action: "anomaly.detected", createdAt: { gte: since }, metadata: { path: ["type"], equals: "over_cap" } },
    });
    if (already === 0) {
      await prisma.auditLog.create({
        data: {
          organizationId,
          storeId,
          action: "anomaly.detected",
          metadata: {
            type: "over_cap",
            severity: "alert",
            day: yKey,
            message: `La pauta de ayer (${fmt(spent)}) pasó tu límite diario de ${fmt(cap)}.`,
          },
        },
      });
      alert = true;
    }
  }

  // 2) Presupuestos activos contra el límite (solo campañas con un conjunto y presupuesto diario,
  //    las mismas que el recomendador sabe cambiar).
  const campaigns = await prisma.metaCampaign.findMany({
    where: { storeId, status: "ACTIVE" },
    select: { id: true, name: true, adSets: { select: { id: true, dailyBudget: true } } },
  });
  const budgets: CampaignBudget[] = campaigns
    .filter((c) => c.adSets.length === 1 && c.adSets[0].dailyBudget)
    .map((c) => ({ campaignId: c.id, name: c.name, adSetId: c.adSets[0].id, budgetCents: Number(c.adSets[0].dailyBudget) }));

  let proposals = 0;
  for (const cut of proposeCuts(cap, budgets)) {
    const pending = await prisma.approvalAction.findFirst({
      where: { storeId, actionType: "budget_update", status: "pending", data: { path: ["campaignId"], equals: cut.campaignId } },
      select: { id: true },
    });
    if (pending) continue;

    const title = `Bajar presupuesto de "${cut.name}" para respetar tu límite`;
    const description = `Tus presupuestos diarios activos suman más que tu límite de ${fmt(cap)}. Propuesta: ${fmt(cut.budgetCents / 100)} → ${fmt(cut.toCents / 100)} por día.`;
    await prisma.approvalAction.create({
      data: {
        storeId,
        actionType: "budget_update",
        title,
        description,
        data: { campaignId: cut.campaignId, adSetId: cut.adSetId, dailyBudgetCents: cut.toCents, previousBudgetCents: cut.budgetCents },
        priority: "high",
        // Regla fija (la suma supera el límite), no un pronóstico.
        confidenceScore: 1,
        reasoning: `Regla del Spend Guard: la suma de presupuestos diarios activos supera el límite de ${fmt(cap)} fijado para esta tienda. Se reduce cada campaña en la misma proporción.`,
        executiveExplanation: description,
        createdBy: "system:spend-guard",
      },
    });
    await notifyApprovers(storeId, title);
    proposals++;
  }
  return { alert, proposals };
}
