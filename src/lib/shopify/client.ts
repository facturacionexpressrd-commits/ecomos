import { createHmac, randomBytes, timingSafeEqual } from "crypto";

// Pin deliberately; bump on purpose, never track "latest"/"unstable".
export const SHOPIFY_API_VERSION = "2025-01";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export type ShopifyAppCredentials = { apiKey: string; apiSecret: string; webhookSecret: string };

/** Comma-separated myshopify domains, normalised. */
function parseShops(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** Shops listed in SHOPIFY_ALT_SHOPS (comma-separated myshopify domains), normalised. */
export function altShops(raw = process.env.SHOPIFY_ALT_SHOPS): string[] {
  return parseShops(raw);
}

/**
 * Ranuras de apps privadas (custom distribution). Shopify ata cada una a sus tiendas, así que cada
 * tienda privada nueva puede necesitar su propia app: SHOPIFY_ALT_* es la primera y
 * SHOPIFY_ALT2_* … SHOPIFY_ALT9_* las siguientes, cada una con _API_KEY, _API_SECRET y _SHOPS.
 */
const ALT_PREFIXES = ["SHOPIFY_ALT", ...Array.from({ length: 8 }, (_, i) => `SHOPIFY_ALT${i + 2}`)];

/**
 * Which Shopify app a shop installs through. Most shops use the main (public) app; shops listed in
 * SHOPIFY_ALT_SHOPS use a second, custom-distribution app, which Shopify locks to specific stores.
 * Keeping it separate leaves the main app free for public distribution.
 */
export function appForShop(shop: string): ShopifyAppCredentials {
  const domain = shop.toLowerCase();
  for (const prefix of ALT_PREFIXES) {
    if (parseShops(process.env[`${prefix}_SHOPS`]).includes(domain)) {
      const apiSecret = env(`${prefix}_API_SECRET`);
      // A custom app signs its webhooks with its own client secret.
      return { apiKey: env(`${prefix}_API_KEY`), apiSecret, webhookSecret: apiSecret };
    }
  }
  return { apiKey: env("SHOPIFY_API_KEY"), apiSecret: env("SHOPIFY_API_SECRET"), webhookSecret: env("SHOPIFY_WEBHOOK_SECRET") };
}

/** Every secret that may sign an incoming webhook: a delivery is genuine if any of our apps signed it. */
export function webhookSecrets(): string[] {
  return [process.env.SHOPIFY_WEBHOOK_SECRET, ...ALT_PREFIXES.map((p) => process.env[`${p}_API_SECRET`])].filter(
    (s): s is string => !!s
  );
}

/** Signed OAuth state: ties the callback to the install request (CSRF) and carries the org + inviting user. */
export function signState(organizationId: string, userId: string): string {
  const nonce = randomBytes(16).toString("hex");
  const payload = Buffer.from(JSON.stringify({ organizationId, userId, nonce })).toString("base64url");
  const signature = createHmac("sha256", env("SHOPIFY_API_SECRET")).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyState(state: string): { organizationId: string; userId: string } | null {
  const [payload, signature] = state.split(".");
  if (!payload || !signature) return null;

  const expected = createHmac("sha256", env("SHOPIFY_API_SECRET")).update(payload).digest("base64url");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const { organizationId, userId } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return { organizationId, userId };
  } catch {
    return null;
  }
}

export function buildAuthorizeUrl(shop: string, state: string): string {
  const url = new URL(`https://${shop}/admin/oauth/authorize`);
  url.searchParams.set("client_id", appForShop(shop).apiKey);
  url.searchParams.set("scope", env("SHOPIFY_SCOPES"));
  url.searchParams.set("redirect_uri", `${env("SHOPIFY_APP_URL")}/api/shopify/callback`);
  url.searchParams.set("state", state);
  return url.toString();
}

/** Respuesta del endpoint de tokens de Shopify. Los campos de expiración vienen solo con expiring=1. */
export type ShopifyTokenResponse = {
  access_token: string;
  scope?: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
};

async function postTokenEndpoint(shop: string, body: Record<string, string>): Promise<ShopifyTokenResponse> {
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(body).toString(),
  });
  if (!res.ok) {
    throw new Error(`Shopify token request failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as ShopifyTokenResponse;
}

/**
 * Cambia el código de OAuth por un token offline QUE EXPIRA (expiring=1): Shopify ya no acepta
 * tokens permanentes en apps creadas desde el 1 de diciembre de 2026, y las públicas los pierden en 2027.
 */
export async function exchangeCodeForToken(shop: string, code: string): Promise<ShopifyTokenResponse> {
  const app = appForShop(shop);
  return postTokenEndpoint(shop, { client_id: app.apiKey, client_secret: app.apiSecret, code, expiring: "1" });
}

/** Renueva un token offline que expira. Devuelve un token y un refresh token nuevos. */
export async function refreshShopifyToken(shop: string, refreshToken: string): Promise<ShopifyTokenResponse> {
  const app = appForShop(shop);
  return postTokenEndpoint(shop, {
    client_id: app.apiKey,
    client_secret: app.apiSecret,
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
}

/**
 * Cambia un token offline permanente por un par que expira, sin sesión de usuario. Shopify invalida
 * el anterior; si la respuesta se pierde, repetir con el mismo token (hasta 7 días) devuelve el mismo par.
 */
export async function exchangeLegacyToken(shop: string, accessToken: string): Promise<ShopifyTokenResponse> {
  const app = appForShop(shop);
  const offline = "urn:shopify:params:oauth:token-type:offline-access-token";
  return postTokenEndpoint(shop, {
    client_id: app.apiKey,
    client_secret: app.apiSecret,
    grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
    subject_token: accessToken,
    subject_token_type: offline,
    requested_token_type: offline,
    expiring: "1",
  });
}

/**
 * true si TODOS los errores son campos de cliente que la app no puede ver: Shopify los devuelve en
 * null y entrega lo demás. "not approved to access the X object" es otra cosa: ahí no llega nada.
 */
export function onlyHiddenFields(errors: unknown): boolean {
  return (
    Array.isArray(errors) &&
    errors.length > 0 &&
    errors.every((e) => /not approved to use the \w+ field/i.test(String((e as { message?: unknown } | null)?.message ?? "")))
  );
}

export async function shopifyGraphQL<T>(
  shop: string,
  accessToken: string,
  query: string,
  variables?: Record<string, unknown>
): Promise<T> {
  const res = await fetch(`https://${shop}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": accessToken,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    throw new Error(`Shopify GraphQL request failed: ${res.status} ${await res.text()}`);
  }

  const json = (await res.json()) as { data?: T; errors?: unknown };
  // Campo tapado (p. ej. el teléfono sin permiso): el resto de la respuesta sirve y se usa.
  if (json.errors && !(json.data && onlyHiddenFields(json.errors))) {
    throw new Error(`Shopify GraphQL errors: ${JSON.stringify(json.errors)}`);
  }
  return json.data as T;
}
