import { describe, expect, it } from "vitest";
import { AGENT_RULES, agentStatus, PARTIAL_NOTES, type AgentName, type Signals } from "@/lib/architecture";

const none: Signals = {
  shopify: false,
  meta: false,
  cj: false,
  claude: false,
  alertWebhook: false,
  supportChannel: false,
  nightly: false,
  supplierHistory: false,
  cashBalance: false,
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
    expect(agentStatus("Pricing Agent", all).status).toBe("partial");
    expect(agentStatus("P3 Agent", all).status).toBe("soon");
  });

  it("pide el saldo o las compras antes de marcar en vivo caja y proveedores", () => {
    const connected = { ...none, shopify: true, claude: true };
    expect(agentStatus("Cash Flow Agent", connected)).toEqual({ status: "connect", needs: ["cashBalance"] });
    expect(agentStatus("Supplier Scoring", connected)).toEqual({ status: "connect", needs: ["supplierHistory"] });
  });

  it("explica qué falta en cada agente en parte", () => {
    for (const name of Object.keys(AGENT_RULES) as AgentName[]) if (AGENT_RULES[name] === "partial") expect(PARTIAL_NOTES[name], name).toBeTruthy();
  });
});
