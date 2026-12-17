import { describe, it, expect, vi, afterEach } from "vitest";
import { createHmac } from "crypto";
import { altShops, appForShop, webhookSecrets } from "../src/lib/shopify/client";
import { verifyWebhookHmac } from "../src/lib/shopify/hmac";

afterEach(() => vi.unstubAllEnvs());

function stubApps() {
  vi.stubEnv("SHOPIFY_API_KEY", "main-key");
  vi.stubEnv("SHOPIFY_API_SECRET", "main-secret");
  vi.stubEnv("SHOPIFY_WEBHOOK_SECRET", "main-webhook");
  vi.stubEnv("SHOPIFY_ALT_API_KEY", "alt-key");
  vi.stubEnv("SHOPIFY_ALT_API_SECRET", "alt-secret");
  vi.stubEnv("SHOPIFY_ALT_SHOPS", " FFN9TX-FF.myshopify.com , other.myshopify.com ");
}

describe("appForShop", () => {
  it("routes listed shops to the second app, case-insensitively", () => {
    stubApps();
    expect(appForShop("ffn9tx-ff.myshopify.com")).toEqual({ apiKey: "alt-key", apiSecret: "alt-secret", webhookSecret: "alt-secret" });
  });
  it("keeps every other shop on the main app", () => {
    stubApps();
    expect(appForShop("ecomos-dev-seed.myshopify.com")).toEqual({
      apiKey: "main-key",
      apiSecret: "main-secret",
      webhookSecret: "main-webhook",
    });
  });
  it("uses the main app for everyone when no second app is configured", () => {
    stubApps();
    vi.stubEnv("SHOPIFY_ALT_SHOPS", "");
    expect(altShops()).toEqual([]);
    expect(appForShop("ffn9tx-ff.myshopify.com").apiKey).toBe("main-key");
  });
});

describe("second private-app slot (SHOPIFY_ALT2_*)", () => {
  function stubSecond() {
    stubApps();
    vi.stubEnv("SHOPIFY_ALT2_API_KEY", "alt2-key");
    vi.stubEnv("SHOPIFY_ALT2_API_SECRET", "alt2-secret");
    vi.stubEnv("SHOPIFY_ALT2_SHOPS", "0c57uv-pt.myshopify.com");
  }
  it("routes its shop to its own app without moving the first slot's shops", () => {
    stubSecond();
    expect(appForShop("0C57UV-PT.myshopify.com")).toEqual({ apiKey: "alt2-key", apiSecret: "alt2-secret", webhookSecret: "alt2-secret" });
    expect(appForShop("ffn9tx-ff.myshopify.com").apiKey).toBe("alt-key");
    expect(appForShop("ecomos-dev-seed.myshopify.com").apiKey).toBe("main-key");
  });
  it("an unset slot never borrows the first slot's shop list", () => {
    stubApps();
    expect(appForShop("ffn9tx-ff.myshopify.com").apiKey).toBe("alt-key");
    expect(appForShop("0c57uv-pt.myshopify.com").apiKey).toBe("main-key");
  });
  it("accepts webhooks signed by the second slot's app", () => {
    stubSecond();
    const body = '{"id":2}';
    const hmac = createHmac("sha256", "alt2-secret").update(body, "utf8").digest("base64");
    expect(webhookSecrets().some((s) => verifyWebhookHmac(body, hmac, s))).toBe(true);
  });
});

describe("webhook signatures", () => {
  const sign = (body: string, secret: string) => createHmac("sha256", secret).update(body, "utf8").digest("base64");
  const accepted = (body: string, hmac: string) => webhookSecrets().some((s) => verifyWebhookHmac(body, hmac, s));

  it("accepts deliveries signed by either app and rejects anything else", () => {
    stubApps();
    const body = '{"id":1}';
    expect(accepted(body, sign(body, "main-webhook"))).toBe(true);
    expect(accepted(body, sign(body, "alt-secret"))).toBe(true);
    expect(accepted(body, sign(body, "attacker"))).toBe(false);
  });
});
