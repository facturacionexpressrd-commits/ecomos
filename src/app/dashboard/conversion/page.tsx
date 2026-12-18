import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { checkProduct, rankProducts, type CroSeverity } from "@/lib/cro/checks";

// Store Conversion Agent: revisa cada producto (descripción, fotos, SEO, inventario, margen, ventas
// de 30 días) y ordena qué arreglar primero. Solo datos que EcomOS tiene; sesiones y carritos
// abandonados no se inventan. Arreglar el copy se hace en la ficha del producto (generador de IA).

const SEV_TONE: Record<CroSeverity, string> = { alta: "bg-red-50 text-red-700", media: "bg-amber-50 text-amber-800", baja: "bg-neutral-100 text-neutral-600" };
const toNum = (d: { toNumber: () => number } | null | undefined) => (d ? d.toNumber() : null);
const compareAt = (raw: unknown): number | null => {
  const v = raw && typeof raw === "object" ? (raw as { compareAtPrice?: unknown }).compareAtPrice : null;
  const n = typeof v === "string" || typeof v === "number" ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

export default async function ConversionPage({ searchParams }: { searchParams: Promise<{ store?: string; todos?: string }> }) {
  const { store: requestedStoreId, todos } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const grants = await loadStoreAccessGrants(user.id);
  if (grants.length === 0) redirect("/dashboard");
  const storeId = requestedStoreId && grants.some((g) => g.storeId === requestedStoreId) ? requestedStoreId : grants[0].storeId;
  if (!hasCapability(grants, storeId, CAPABILITIES.storeRead)) {
    return <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">No tienes acceso a esta tienda.</div>;
  }

  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 30);

  const [products, sold] = await Promise.all([
    prisma.product.findMany({
      where: { storeId, NOT: { status: "ARCHIVED" } },
      take: 300,
      select: {
        id: true,
        title: true,
        status: true,
        raw: true,
        variants: { select: { id: true, price: true, cost: true, raw: true, inventoryLevels: { select: { available: true } } } },
      },
    }),
    prisma.orderLineItem.groupBy({
      by: ["variantId"],
      where: { storeId, variantId: { not: null }, order: { placedAt: { gte: since } } },
      _sum: { quantity: true },
    }),
  ]);
  const soldByVariant = new Map(sold.map((s) => [s.variantId, s._sum.quantity ?? 0]));

  const results = rankProducts(
    products.map((p) => {
      const unitsSold30d = p.variants.reduce((s, v) => s + (soldByVariant.get(v.id) ?? 0), 0);
      return {
        ...checkProduct({
          id: p.id,
          title: p.title,
          status: p.status,
          raw: p.raw,
          unitsSold30d,
          variants: p.variants.map((v) => ({
            price: toNum(v.price),
            cost: toNum(v.cost),
            compareAtPrice: compareAt(v.raw),
            available: v.inventoryLevels.length ? v.inventoryLevels.reduce((s, l) => s + l.available, 0) : null,
          })),
        }),
        unitsSold30d,
      };
    }),
  );

  const withIssues = results.filter((r) => r.findings.length > 0);
  const shown = todos ? results : withIssues;
  const avg = results.length ? Math.round(results.reduce((s, r) => s + r.score, 0) / results.length) : null;
  const notSynced = results.filter((r) => !r.synced).length;
  const high = results.reduce((s, r) => s + r.findings.filter((f) => f.severity === "alta").length, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Conversión"
        title="Agente de conversión"
        subtitle="Revisa cada producto con los datos de tu tienda y te dice qué arreglar primero. Los peor puntuados y más vendidos van arriba."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Puntaje promedio</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-neutral-900">{avg ?? "—"}<span className="text-sm text-neutral-400">/100</span></p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Productos con algo que arreglar</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-neutral-900">{withIssues.length} <span className="text-sm text-neutral-400">de {results.length}</span></p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Problemas graves</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-red-700">{high}</p>
        </div>
      </div>

      <p className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-xs text-neutral-600">
        Qué no mide todavía: visitas, tasa de conversión por producto y carritos abandonados (Shopify no los entrega con los permisos actuales).
        {notSynced > 0 && ` ${notSynced} ${notSynced === 1 ? "producto aún no trae" : "productos aún no traen"} descripción y fotos: llegan en la próxima sincronización.`}
      </p>

      <div className="flex gap-2 text-sm">
        <Link href={`/dashboard/conversion?store=${storeId}`} className={`rounded-full px-3 py-1 ${!todos ? "bg-neutral-900 text-white" : "border border-neutral-200 text-neutral-700"}`}>
          Con problemas
        </Link>
        <Link href={`/dashboard/conversion?store=${storeId}&todos=1`} className={`rounded-full px-3 py-1 ${todos ? "bg-neutral-900 text-white" : "border border-neutral-200 text-neutral-700"}`}>
          Todos
        </Link>
      </div>

      {shown.length === 0 ? (
        <EmptyState title={results.length ? "Nada urgente" : "Sin productos"}>
          {results.length ? "Ningún producto tiene problemas detectables con los datos actuales." : "Conecta una tienda y sincroniza productos para revisarlos."}
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {shown.map((r) => (
            <div key={r.id} className="rounded-xl border border-neutral-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-neutral-900">{r.title}</p>
                  <p className="text-xs text-neutral-500">{r.unitsSold30d} unidades vendidas en 30 días</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`font-mono text-lg font-semibold ${r.score < 50 ? "text-red-700" : r.score < 80 ? "text-amber-700" : "text-lime-700"}`}>{r.score}</span>
                  <Link href={`/dashboard/products/${r.id}?store=${storeId}`} className="rounded-md border border-neutral-200 px-3 py-1.5 text-sm text-neutral-700">
                    Arreglar
                  </Link>
                </div>
              </div>
              {r.findings.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {r.findings.map((f) => (
                    <li key={f.code} className="flex gap-2 text-sm">
                      <span className={`h-fit whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${SEV_TONE[f.severity]}`}>{f.severity}</span>
                      <span>
                        <span className="text-neutral-900">{f.text}</span> <span className="text-neutral-500">{f.fix}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
