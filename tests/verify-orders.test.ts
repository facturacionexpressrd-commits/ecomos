import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = { orders: 21, stale: 0 };
const update = vi.fn();
const audit = vi.fn();
const enqueue = vi.fn();
vi.mock("@/lib/db", () => ({
  prisma: {
    order: { count: async () => db.orders },
    $queryRaw: async () => [{ n: db.stale }],
    store: { update },
    auditLog: { create: audit },
  },
}));
vi.mock("@/lib/shopify/token", () => ({ getStoreAccessToken: async () => "t" }));
vi.mock("@/lib/jobs/boss", () => ({ enqueueSyncStore: enqueue }));

const { compareCounts, verifyOrders } = await import("@/lib/shopify/verify-orders");
const { onlyHiddenFields, shopifyGraphQL } = await import("@/lib/shopify/client");
const { describeActivity } = await import("@/lib/activity");

const store = { id: "s1", organizationId: "o1", shopDomain: "demo.myshopify.com" };
const answer = (body: unknown) => {
  const f = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body)));
  vi.stubGlobal("fetch", f);
  return f;
};
const count = (n: number, precision = "EXACT") => answer({ data: { ordersCount: { count: n, precision } } });

beforeEach(() => {
  db.orders = 21;
  db.stale = 0;
  for (const f of [update, audit, enqueue]) f.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("verifyOrders", () => {
  it("todo completo: lo anota y no vuelve a traer nada", async () => {
    const f = count(21);
    expect(await verifyOrders(store, new Date("2026-12-26T11:00:00Z"))).toMatchObject({ refetch: false, check: { missing: 0, extra: 0 } });
    expect(update).not.toHaveBeenCalled();
    expect(JSON.parse(String(f.mock.calls[0][1]?.body)).variables.query).toBe("created_at:>='2026-11-01T11:00:00.000Z' created_at:<='2026-12-26T10:45:00.000Z'");
  });
  it("si faltan, reinicia la marca de órdenes y pide sincronizar", async () => {
    count(24);
    expect(await verifyOrders(store)).toMatchObject({ refetch: true, check: { missing: 3 } });
    expect(update).toHaveBeenCalledWith({ where: { id: "s1" }, data: { ordersSyncedAt: null } });
    expect(enqueue).toHaveBeenCalledWith({ storeId: "s1" });
  });
  it("órdenes sin estado de envío también se releen", async () => {
    count(21);
    db.stale = 21;
    expect((await verifyOrders(store)).refetch).toBe(true);
  });
  it("órdenes de más no disparan nada ni se borran", async () => {
    count(20);
    expect(await verifyOrders(store)).toMatchObject({ refetch: false, check: { extra: 1 } });
  });
  it("con un conteo estimado no opina", async () => {
    expect(compareCounts({ count: 10000, precision: "AT_LEAST" }, 9000)).toBeNull();
    count(10000, "AT_LEAST");
    await verifyOrders(store);
    expect(audit).not.toHaveBeenCalled();
  });
  it("se lee en Actividad", () => {
    const line = (metadata: object) => describeActivity({ action: "shopify.orders_checked", metadata, userId: null });
    expect(line({ shopify: 21, ecomos: 21, missing: 0, extra: 0 })).toMatchObject({ status: "auto" });
    expect(line({ shopify: 24, ecomos: 21, missing: 3, extra: 0 })).toMatchObject({ status: "error" });
  });
});

describe("campos tapados por Shopify", () => {
  const phone = { message: "This app is not approved to use the phone field. See https://partners.shopify.com/…" };
  const object = { message: "This app is not approved to access the Customer object." };
  it("sin permiso de teléfono, usa el resto", async () => {
    answer({ data: { customers: [{ id: 1, phone: null }] }, errors: [phone] });
    expect(await shopifyGraphQL("d", "t", "q")).toEqual({ customers: [{ id: 1, phone: null }] });
  });
  it("cualquier otro error sigue fallando", async () => {
    expect(onlyHiddenFields([phone, object])).toBe(false);
    expect(onlyHiddenFields([])).toBe(false);
    answer({ data: { customers: null }, errors: [object] });
    await expect(shopifyGraphQL("d", "t", "q")).rejects.toThrow("not approved to access");
  });
});
