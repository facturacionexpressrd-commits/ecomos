import { describe, expect, it } from "vitest";
import { nightlyMeta, readNightly } from "@/lib/jobs/nightly-status";
import { describeActivity } from "@/lib/activity";

const good = { tokenOk: true, webhooksOk: true, syncOk: true };

describe("estado del trabajo nocturno", () => {
  it("todo bien", () => {
    expect(readNightly(nightlyMeta(good, false))).toEqual({ ok: true, issues: [] });
  });
  it("un token que no se renovó ya no pasa como sin fallas", () => {
    const meta = nightlyMeta({ ...good, tokenOk: false }, false);
    expect(meta).toEqual({ storeOk: true, jobFailed: false, issues: ["token"] });
    expect(readNightly(meta).ok).toBe(false);
    const line = describeActivity({ action: "nightly.completed", metadata: meta, userId: null });
    expect(line.status).toBe("error");
    expect(line.text).toContain("renovar la conexión con Shopify");
  });
  it("distingue sincronización de otros pasos", () => {
    expect(nightlyMeta({ ...good, syncOk: false }, true).issues).toEqual(["sync"]);
    expect(nightlyMeta(good, true).issues).toEqual(["job"]);
  });
  it("lee filas anteriores y no confía en metadata rara", () => {
    expect(readNightly({ storeOk: true, jobFailed: false }).ok).toBe(true);
    expect(readNightly({ storeOk: false, jobFailed: true }).ok).toBe(false);
    expect(readNightly(null).ok).toBe(false);
  });
});
