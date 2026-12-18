import { describe, expect, it } from "vitest";
import { describeActivity } from "@/lib/activity";

describe("describeActivity", () => {
  it("marca como error una aprobación que falló al ejecutarse", () => {
    const line = describeActivity({
      action: "approval.decided",
      metadata: { decision: "approved", outcome: "failed", actionType: "budget_update" },
      userId: "u1",
    });
    expect(line).toMatchObject({ module: "Cerebro", status: "error" });
  });

  it("distingue acciones automáticas de las hechas por una persona", () => {
    expect(describeActivity({ action: "meta_campaign_paused", metadata: null, userId: null }).status).toBe("auto");
    expect(describeActivity({ action: "meta_campaign_paused", metadata: null, userId: "u1" }).status).toBe("persona");
  });

  it("una sincronización con errores es un error", () => {
    const line = describeActivity({ action: "meta_sync_completed", metadata: { errors: ["x", "y"] }, userId: null });
    expect(line.status).toBe("error");
    expect(line.text).toContain("2 errores");
  });

  it("nunca expone el correo de una invitación", () => {
    const line = describeActivity({ action: "invitation.created", metadata: { email: "ana@example.com" }, userId: "u1" });
    expect(line.text).not.toContain("@");
  });

  it("tolera metadata con forma inesperada", () => {
    const line = describeActivity({ action: "meta_campaign_budget_updated", metadata: ["raro"], userId: "u1" });
    expect(line.text).toBe("Cambió un presupuesto");
  });

  it("nombra los creativos aprobados", () => {
    const line = describeActivity({
      action: "approval.decided",
      metadata: { decision: "approved", outcome: "approved_no_executor", actionType: "creative_approval" },
      userId: "u1",
    });
    expect(line).toMatchObject({ status: "aprobado", text: "Aprobado: creativo" });
  });

  it("el trabajo nocturno con fallas es un error", () => {
    expect(describeActivity({ action: "nightly.completed", metadata: { storeOk: true, jobFailed: false }, userId: null }).status).toBe("auto");
    expect(describeActivity({ action: "nightly.completed", metadata: { storeOk: false, jobFailed: true }, userId: null }).status).toBe("error");
  });

  it("los permisos faltantes de Shopify son un error legible", () => {
    const line = describeActivity({ action: "shopify.access_denied", metadata: { resources: ["customers", "orders"] }, userId: null });
    expect(line.status).toBe("error");
    expect(line.text).toContain("clientes, órdenes");
  });

  it("las alertas del día son errores visibles y las buenas noticias no", () => {
    const alert = describeActivity({ action: "anomaly.detected", metadata: { type: "spend_spike", severity: "alert", message: "La pauta se disparó" }, userId: null });
    expect(alert).toMatchObject({ agent: "Spend Guard", status: "error", text: "La pauta se disparó" });
    expect(describeActivity({ action: "anomaly.detected", metadata: { type: "sales_spike", severity: "info", message: "Buen día" }, userId: null }).status).toBe("auto");
  });
});
