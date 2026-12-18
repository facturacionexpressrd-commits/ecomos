import { createClient } from "@/lib/supabase/server";
import { loadStoreAccessGrants, hasCapability } from "@/lib/auth/capabilities";

// Sesión + capacidad sobre una tienda, para las rutas de competidores.
export async function authorizeStore(storeId: string | null, capability: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized", status: 401 } as const;
  if (!storeId) return { error: "Invalid parameters", status: 400 } as const;
  const grants = await loadStoreAccessGrants(user.id);
  if (!hasCapability(grants, storeId, capability)) return { error: "Access denied", status: 403 } as const;
  return { user } as const;
}
