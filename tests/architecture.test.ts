import { describe, expect, it } from "vitest";
import { agentStatus, type Signals } from "@/lib/architecture";

const none: Signals = {
  shopify: false,
  meta: false,
  cj: false,
  claude: false,
  alertWebhook: false,
  supportChannel: false,
  nightly: false,
};

describe("agentStatus", () => {
  it("pide lo que falta, y solo lo que falta", () => {
    expect(agentStatus("Attribution Agent", { ...none, shopify: true })).toEqual({ status: "connect", needs: ["meta"] });
    expect(agentStatus("Meta Ads Agent", none)).toEqual({ status: "connect", needs: ["meta"] });
  });

  it("queda en vivo cuando todo está conectado", () => {
    expect(agentStatus("Fulfillment Agent", { ...none, shopify: true, cj: true }).status).toBe("live");
    expect(agentStatus("Approval Agent", none).status).toBe("live");
  });

  it("no marca en vivo lo que no está construido, aunque todo esté conectado", () => {
    const all = Object.fromEntries(Object.keys(none).map((k) => [k, true])) as Signals;
    expect(agentStatus("Returns Agent", all).status).toBe("missing");
    expect(agentStatus("Pricing Agent", all).status).toBe("partial");
    expect(agentStatus("P3 Agent", all).status).toBe("soon");
  });
});
