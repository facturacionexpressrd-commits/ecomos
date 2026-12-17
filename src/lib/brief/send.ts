// Manda el brief de la mañana a quienes pueden aprobar en cada tienda (notificación en la app y,
// si su preferencia lo permite, correo). Tiendas sin ventas, sin decisiones y sin problemas no
// mandan nada: un correo diario vacío entrena a la gente a ignorarlo.

import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { NotificationService } from "@/lib/notifications/service";
import { reportError } from "@/lib/alerts";
import { buildBrief } from "./build";
import { briefSummary, isQuiet } from "./summary";

export async function sendDailyBriefs(storeIds: string[], now: Date) {
  let sent = 0;
  let quiet = 0;
  let failed = 0;

  for (const storeId of storeIds) {
    try {
      const brief = await buildBrief(storeId, now);
      if (isQuiet(brief)) {
        quiet++;
        continue;
      }
      const fmt = (n: number) =>
        new Intl.NumberFormat("es-DO", { style: "currency", currency: brief.currency, maximumFractionDigits: 0 }).format(n);
      const { title, lines } = briefSummary(brief, fmt);

      const approvers = await prisma.userStoreAccess.findMany({
        where: { storeId, role: { capabilities: { has: CAPABILITIES.approvalsDecide } } },
        select: { userId: true },
      });
      for (const { userId } of approvers) {
        await NotificationService.notify(storeId, userId, "daily_brief", title, lines.join("\n"), `/dashboard/brief?store=${storeId}`);
      }
      sent++;
    } catch (err) {
      failed++;
      await reportError(err, { where: "sendDailyBriefs", storeId });
    }
  }

  return { sent, quiet, failed };
}
