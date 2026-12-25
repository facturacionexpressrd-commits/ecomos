// Une el historial del navegador con el guardado en el servidor. Sin dependencias: corre en el cliente.
type Mergeable = { id: string; updatedAt: number; saved?: boolean; turns: unknown[] };

/**
 * - La copia del servidor manda, salvo que la local tenga más mensajes (aún sin guardar).
 * - Una conversación ya guardada que el servidor no devuelve se borró en otro equipo: se quita.
 *   Las creadas o cambiadas después de pedir la lista (`requestedAt`) se conservan.
 * - Las que nunca se guardaron se quedan solo en este navegador.
 */
export function mergeThreads<T extends Mergeable>(local: T[], remote: T[], requestedAt: number): T[] {
  const byId = new Map<string, T>(remote.map((th) => [th.id, th]));
  for (const th of local) {
    const server = byId.get(th.id);
    if (server ? th.turns.length > server.turns.length : !th.saved || th.updatedAt >= requestedAt) byId.set(th.id, th);
  }
  return [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}
