import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createClient } from "@/lib/supabase/server";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { encryptSecret } from "@/lib/crypto";
import { fetchPhoneInfo } from "@/lib/support/whatsapp";

// Conecta o desconecta el número de WhatsApp Business de una tienda. El token lo pega la persona;
// se verifica contra Meta, se guarda cifrado y nunca se devuelve. store:connect.

async function authorize(storeId: string | null) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized", status: 401 } as const;
  if (!storeId) return { error: "Invalid parameters", status: 400 } as const;
  const grants = await loadStoreAccessGrants(user.id);
  if (!hasCapability(grants, storeId, CAPABILITIES.storeConnect)) return { error: "Access denied", status: 403 } as const;
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { organizationId: true } });
  if (!store) return { error: "Not found", status: 404 } as const;
  return { user, store } as const;
}

export async function POST(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown; phoneNumberId?: unknown; accessToken?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorize(storeId);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const phoneNumberId = typeof input.phoneNumberId === "string" ? input.phoneNumberId.trim() : "";
  const accessToken = typeof input.accessToken === "string" ? input.accessToken.trim() : "";
  if (!/^\d{6,25}$/.test(phoneNumberId)) return NextResponse.json({ error: "El Phone number ID son solo dígitos (lo ves en WhatsApp → API Setup)" }, { status: 400 });
  if (accessToken.length < 20) return NextResponse.json({ error: "Pega el token de acceso" }, { status: 400 });

  const other = await prisma.whatsAppChannel.findUnique({ where: { phoneNumberId }, select: { storeId: true } });
  if (other && other.storeId !== storeId) return NextResponse.json({ error: "Ese número ya está conectado a otra tienda" }, { status: 409 });

  const info = await fetchPhoneInfo(phoneNumberId, accessToken);
  if ("error" in info) return NextResponse.json({ error: `Meta rechazó el número o el token: ${info.error}` }, { status: 400 });

  const data = { phoneNumberId, displayPhone: info.displayPhone, verifiedName: info.verifiedName, accessTokenEncrypted: encryptSecret(accessToken), connectedBy: auth.user.id };
  await prisma.$transaction([
    prisma.whatsAppChannel.upsert({ where: { storeId: storeId! }, create: { storeId: storeId!, ...data }, update: data }),
    prisma.auditLog.create({ data: { organizationId: auth.store.organizationId, storeId: storeId!, userId: auth.user.id, action: "whatsapp.connected", metadata: {} } }),
  ]);
  return NextResponse.json({ ok: true, displayPhone: info.displayPhone, verifiedName: info.verifiedName });
}

export async function DELETE(req: NextRequest) {
  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const auth = await authorize(storeId);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  await prisma.whatsAppChannel.deleteMany({ where: { storeId: storeId! } });
  return NextResponse.json({ ok: true });
}
