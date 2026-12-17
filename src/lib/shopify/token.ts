// Único punto para obtener el token de Shopify de una tienda. Si el token expira (apps creadas desde
// dic-2026), lo renueva antes de que venza con el refresh token y guarda el par nuevo cifrado.
// Las tiendas con token permanente (sin accessTokenExpiresAt) siguen igual.
//
// Nunca expongas el resultado al navegador: es un token en claro.

import { prisma } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { refreshShopifyToken, type ShopifyTokenResponse } from "@/lib/shopify/client";

/** Renovar si quedan menos de 5 minutos: cubre relojes desfasados y llamadas largas. */
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

export function needsRefresh(accessTokenExpiresAt: Date | null, now: Date): boolean {
  if (!accessTokenExpiresAt) return false; // token permanente
  return accessTokenExpiresAt.getTime() - now.getTime() < REFRESH_MARGIN_MS;
}

/** Columnas de Store a guardar a partir de una respuesta de token (de OAuth o de renovación). */
export function tokenColumns(res: ShopifyTokenResponse, now: Date) {
  const at = (seconds: number | undefined) => (seconds ? new Date(now.getTime() + seconds * 1000) : null);
  return {
    accessTokenEncrypted: encryptSecret(res.access_token),
    refreshTokenEncrypted: res.refresh_token ? encryptSecret(res.refresh_token) : null,
    accessTokenExpiresAt: at(res.expires_in),
    refreshTokenExpiresAt: at(res.refresh_token_expires_in),
  };
}

export class StoreTokenError extends Error {}

/** Token en claro, válido por al menos unos minutos, para llamar al Admin API de esta tienda. */
export async function getStoreAccessToken(storeId: string, now = new Date()): Promise<string> {
  const store = await prisma.store.findUniqueOrThrow({
    where: { id: storeId },
    select: {
      shopDomain: true,
      accessTokenEncrypted: true,
      refreshTokenEncrypted: true,
      accessTokenExpiresAt: true,
    },
  });
  if (!store.accessTokenEncrypted) throw new StoreTokenError(`La tienda ${storeId} no tiene conexión con Shopify.`);
  if (!needsRefresh(store.accessTokenExpiresAt, now)) return decryptSecret(store.accessTokenEncrypted);

  if (!store.refreshTokenEncrypted) {
    throw new StoreTokenError(`El token de ${store.shopDomain} venció y no hay refresh token: reconecta la tienda.`);
  }

  const fresh = await refreshShopifyToken(store.shopDomain, decryptSecret(store.refreshTokenEncrypted));
  const columns = tokenColumns(fresh, now);

  // Si otra ejecución renovó primero, la suya ya está guardada: no la pisamos y usamos la nuestra
  // (Shopify mantiene el refresh anterior hasta que se usa el nuevo, así que ambas sirven un rato).
  await prisma.store.updateMany({
    where: { id: storeId, accessTokenExpiresAt: store.accessTokenExpiresAt },
    data: columns,
  });
  return fresh.access_token;
}
