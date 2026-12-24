import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/crypto", () => ({
  encryptSecret: (s: string) => `enc(${s})`,
  decryptSecret: (s: string) => s.replace(/^enc\((.*)\)$/, "$1"),
}));
const store = { findUniqueOrThrow: vi.fn(), updateMany: vi.fn() };
vi.mock("@/lib/db", () => ({ prisma: { store } }));
const exchangeLegacyToken = vi.fn();
vi.mock("@/lib/shopify/client", () => ({ exchangeLegacyToken, refreshShopifyToken: vi.fn() }));

const { needsRefresh, tokenColumns, migrateLegacyToken } = await import("@/lib/shopify/token");

const now = new Date("2026-12-17T20:00:00Z");

describe("needsRefresh", () => {
  it("un token permanente nunca se renueva", () => {
    expect(needsRefresh(null, now)).toBe(false);
  });
  it("renueva cuando faltan menos de 5 minutos o ya venció", () => {
    expect(needsRefresh(new Date("2026-12-17T20:04:00Z"), now)).toBe(true);
    expect(needsRefresh(new Date("2026-12-17T19:00:00Z"), now)).toBe(true);
    expect(needsRefresh(new Date("2026-12-17T20:30:00Z"), now)).toBe(false);
  });
});

describe("tokenColumns", () => {
  it("calcula las expiraciones y cifra ambos tokens", () => {
    const cols = tokenColumns(
      { access_token: "shpat_a", refresh_token: "shprt_b", expires_in: 3600, refresh_token_expires_in: 7776000 },
      now
    );
    expect(cols).toEqual({
      accessTokenEncrypted: "enc(shpat_a)",
      refreshTokenEncrypted: "enc(shprt_b)",
      accessTokenExpiresAt: new Date("2026-12-17T21:00:00Z"),
      refreshTokenExpiresAt: new Date("2027-03-17T20:00:00Z"),
    });
  });
  it("un token permanente deja las columnas nuevas vacías", () => {
    expect(tokenColumns({ access_token: "shpat_a" }, now)).toEqual({
      accessTokenEncrypted: "enc(shpat_a)",
      refreshTokenEncrypted: null,
      accessTokenExpiresAt: null,
      refreshTokenExpiresAt: null,
    });
  });
});

describe("migrateLegacyToken", () => {
  const legacy = {
    shopDomain: "dev.myshopify.com",
    accessTokenEncrypted: "enc(shpat_old)",
    refreshTokenEncrypted: null,
    accessTokenExpiresAt: null,
  };
  beforeEach(() => {
    vi.resetAllMocks();
    store.findUniqueOrThrow.mockResolvedValue(legacy);
  });

  it("cambia el token permanente y guarda el par, solo si la fila no cambió", async () => {
    exchangeLegacyToken.mockResolvedValue({ access_token: "a", refresh_token: "r", expires_in: 3600 });
    expect(await migrateLegacyToken("s1", now)).toBe(true);
    expect(exchangeLegacyToken).toHaveBeenCalledWith("dev.myshopify.com", "shpat_old");
    expect(store.updateMany).toHaveBeenCalledWith({
      where: { id: "s1", accessTokenEncrypted: "enc(shpat_old)" },
      data: expect.objectContaining({ accessTokenEncrypted: "enc(a)", refreshTokenEncrypted: "enc(r)" }),
    });
  });

  it("no toca una tienda que ya usa token que expira", async () => {
    store.findUniqueOrThrow.mockResolvedValue({ ...legacy, accessTokenExpiresAt: now });
    expect(await migrateLegacyToken("s1", now)).toBe(false);
    expect(exchangeLegacyToken).not.toHaveBeenCalled();
  });

  it("no guarda nada si Shopify rechaza o no devuelve el refresh token", async () => {
    exchangeLegacyToken.mockRejectedValueOnce(new Error("401"));
    await expect(migrateLegacyToken("s1", now)).rejects.toThrow("401");
    exchangeLegacyToken.mockResolvedValueOnce({ access_token: "a" });
    await expect(migrateLegacyToken("s1", now)).rejects.toThrow("renovable");
    expect(store.updateMany).not.toHaveBeenCalled();
  });
});
