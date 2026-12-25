import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { deleteConversation, isConversationId, listConversations } from "@/lib/agents/history";

async function currentUserId() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

/** Conversaciones del usuario en una tienda a la que tiene acceso. */
export async function GET(req: NextRequest) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  const storeId = req.nextUrl.searchParams.get("storeId");
  if (!storeId) return NextResponse.json({ error: "Falta la tienda." }, { status: 400 });
  if (!hasCapability(await loadStoreAccessGrants(userId), storeId, CAPABILITIES.storeRead)) {
    return NextResponse.json({ error: "No tienes acceso a esta tienda." }, { status: 403 });
  }

  return NextResponse.json({ conversations: await listConversations(userId, storeId) });
}

/** Borra una conversación propia. */
export async function DELETE(req: NextRequest) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id");
  if (!isConversationId(id)) return NextResponse.json({ error: "Conversación inválida." }, { status: 400 });

  await deleteConversation(userId, id);
  return NextResponse.json({ ok: true });
}
