import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/crypto", () => ({
  encryptSecret: (s: string) => `enc(${s})`,
  decryptSecret: (s: string) => s.replace(/^enc\((.*)\)$/, "$1"),
}));
vi.mock("@/lib/db", () => ({ prisma: {} }));

const { needsRefresh, tokenColumns } = await import("@/lib/shopify/token");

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
