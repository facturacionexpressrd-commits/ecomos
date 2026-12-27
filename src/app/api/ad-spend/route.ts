import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { dayKey } from "@/lib/day";
import { createClient } from "@/lib/supabase/server";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { AD_CHANNELS, parseSpendCsv, type AdChannel, type SpendImportRow } from "@/lib/finance/ad-spend";

// Carga de gasto de pauta fuera de Meta (TikTok, Google, otro): un día a mano o un CSV completo.
// Un mismo canal y día se sobreescribe (reimportar corrige, no duplica). campaigns:manage.

const MAX_ROWS = 400;

async function authorize(storeId: string | null) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized", status: 401 } as const;
  if (!storeId) return { error: "Invalid parameters", status: 400 } as const;
  const grants = await loadStoreAccessGrants(user.id);
  if (!hasCapability(grants, storeId, CAPABILITIES.campaignsManage)) return { error: "Access denied", status: 403 } as const;
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { organizationId: true } });
  if (!store) return { error: "Not found", status: 404 } as const;
  return { user, store } as const;
}

export async function POST(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const channel = typeof input.channel === "string" && (AD_CHANNELS as readonly string[]).includes(input.channel) ? (input.channel as AdChannel) : null;
  const auth = await authorize(storeId);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!channel) return NextResponse.json({ error: "Elige un canal" }, { status: 400 });

  let rows: SpendImportRow[];
  let bad: number[] = [];
  if (typeof input.csv === "string") {
    ({ rows, bad } = parseSpendCsv(input.csv.slice(0, 100_000), channel));
  } else {
    const line = [input.date, input.spend, input.conversions, input.revenue].map((v) => String(v ?? "")).join(";");
    ({ rows, bad } = parseSpendCsv(line, channel));
  }
  if (!rows.length) return NextResponse.json({ error: "No se encontró ninguna fila válida (fecha y gasto)", bad }, { status: 400 });
  if (rows.length > MAX_ROWS) return NextResponse.json({ error: `Máximo ${MAX_ROWS} días por carga` }, { status: 400 });
  const today = dayKey(new Date());
  if (rows.some((r) => r.date > today)) return NextResponse.json({ error: "Hay fechas en el futuro" }, { status: 400 });

  await prisma.$transaction([
    ...rows.map((r) =>
      prisma.adSpendDaily.upsert({
        where: { storeId_channel_date: { storeId: storeId!, channel: r.channel, date: new Date(`${r.date}T00:00:00Z`) } },
        create: {
          storeId: storeId!,
          channel: r.channel,
          date: new Date(`${r.date}T00:00:00Z`),
          spend: r.spend,
          conversions: r.conversions,
          revenue: r.revenue,
          source: typeof input.csv === "string" ? "csv" : "manual",
          createdBy: auth.user.id,
        },
        update: { spend: r.spend, conversions: r.conversions, revenue: r.revenue, source: typeof input.csv === "string" ? "csv" : "manual", createdBy: auth.user.id },
      }),
    ),
    prisma.auditLog.create({
      data: { organizationId: auth.store.organizationId, storeId: storeId!, userId: auth.user.id, action: "ad_spend.imported", metadata: { channel, days: rows.length } },
    }),
  ]);
  return NextResponse.json({ ok: true, saved: rows.length, bad });
}

export async function DELETE(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown; id?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorize(storeId);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (typeof input.id !== "string") return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
  const res = await prisma.adSpendDaily.deleteMany({ where: { id: input.id, storeId: storeId! } });
  return NextResponse.json({ ok: res.count > 0 });
}
