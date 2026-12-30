import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { authorizeStore } from "@/lib/competitors/access";
import { CASH_AUDIT_ACTION, parseCash } from "@/lib/finance/cash-flow";
import { reportError } from "@/lib/alerts";
import { getT } from "@/lib/i18n/server";

// Cash Flow Agent: guarda el saldo y los gastos fijos que escribe una persona. Quien puede decidir
// aprobaciones de dinero puede cambiarlo.
export async function POST(req: NextRequest) {
  const t = await getT();
  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown; balance?: unknown; monthlyFixed?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorizeStore(storeId, CAPABILITIES.approvalsDecide);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const cash = parseCash(input);
  if (!storeId || !cash) return NextResponse.json({ error: t("cash.invalid") }, { status: 400 });
  try {
    const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { organizationId: true } });
    await prisma.auditLog.create({ data: { organizationId: store.organizationId, userId: auth.user.id, storeId, action: CASH_AUDIT_ACTION, metadata: cash } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    await reportError(err, { where: "finance.cash", storeId });
    return NextResponse.json({ error: t("cash.fail") }, { status: 500 });
  }
}
