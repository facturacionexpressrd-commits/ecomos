// Aplica, antes de compilar en producción, las migraciones de la lista que falten. Existe porque el
// historial de Prisma de la base no está completo y `prisma migrate deploy` no es seguro aquí.
//
// - Solo corre en el despliegue de producción de Vercel: las vistas previas comparten la misma base.
// - Cada archivo es una transacción y se salta si su tabla de prueba ya existe.
// - Si algo falla, el build falla y sigue en línea la versión anterior.
import { readFileSync } from "node:fs";
import pg from "pg";

const RELEASES = [
  {
    file: "prisma/migrations/20261226000000_purchasing/migration.sql",
    tables: ["Vendor", "PurchaseOrder", "PurchaseOrderItem", "OrderDispatch"],
  },
];

if (process.env.VERCEL_ENV !== "production") {
  console.log("[release-sql] No es producción: no se toca la base.");
  process.exit(0);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15_000 });
const present = async (tables) => {
  const { rows } = await client.query(
    "select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname = any($1)",
    [tables]
  );
  return rows;
};

try {
  await client.connect();
  for (const { file, tables } of RELEASES) {
    const before = await present(tables);
    if (before.length === tables.length) {
      console.log(`[release-sql] Ya aplicada: ${file}`);
      continue;
    }
    // Unas sí y otras no: alguien la tocó a mano. No se adivina.
    if (before.length > 0) throw new Error(`Aplicada a medias: ${file} (${before.map((r) => r.relname).join(", ")})`);
    // Si otra consulta tiene bloqueada una tabla, se rinde en vez de frenar la tienda.
    await client.query(`SET lock_timeout = '10s';\n${readFileSync(file, "utf8")}`);
    const after = await present(tables);
    if (after.length !== tables.length || after.some((r) => !r.relrowsecurity)) throw new Error(`Quedó incompleta: ${file}`);
    console.log(`[release-sql] Aplicada: ${file} (${after.length} tablas, RLS activo)`);
  }
} catch (err) {
  // Solo el mensaje: el error completo podría traer datos de la conexión.
  console.error(`[release-sql] ${err instanceof Error ? err.message : "error"}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
