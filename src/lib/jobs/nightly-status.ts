// Qué cuenta como falla del trabajo nocturno. Una sola regla para Actividad, El Cerebro y la barra de
// estado. Puro; probado en tests/nightly-status.test.ts.

/** token: no se pudo renovar la conexión con Shopify. sync: tienda sin sincronizar. job: otro paso. */
export type NightlyIssue = "token" | "sync" | "job";

export type NightlyMeta = { storeOk: boolean; jobFailed: boolean; issues: NightlyIssue[] };

export function nightlyMeta(store: { tokenOk: boolean; webhooksOk: boolean; syncOk: boolean }, jobFailed: boolean): NightlyMeta {
  const storeOk = store.webhooksOk && store.syncOk;
  const issues: NightlyIssue[] = [];
  if (!store.tokenOk) issues.push("token");
  if (!storeOk) issues.push("sync");
  // La falla de otra tienda también marca jobFailed; aquí solo importa si hay algo más que revisar.
  if (jobFailed && storeOk) issues.push("job");
  return { storeOk, jobFailed, issues };
}

/** Lee la fila guardada. Las filas viejas no traen `issues` y se juzgan por los otros dos campos. */
export function readNightly(metadata: unknown): { ok: boolean; issues: NightlyIssue[] } {
  const m = (metadata && typeof metadata === "object" ? metadata : {}) as Record<string, unknown>;
  const issues = (Array.isArray(m.issues) ? m.issues : []).filter((i): i is NightlyIssue => i === "token" || i === "sync" || i === "job");
  return { ok: m.storeOk === true && m.jobFailed === false && issues.length === 0, issues };
}
