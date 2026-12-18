import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { PageHeader, EmptyState } from "@/components/dashboard/ui/PageHeader";
import { BulkCostEditor, type CostRow } from "@/components/products/BulkCostEditor";

// Costos en bloque: todas las variantes de la tienda (por defecto, solo las que no tienen costo).
// Sin costos no hay utilidad real en Finanzas, el brief ni el margen por producto.

export default async function BulkCostsPage({
  searchParams,
}: {
  searchParams: Promise<{ store?: string; todos?: string }>;
}) {
  const { store: requestedStoreId, todos } = await searchParams;
  const showAll = todos === "1";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const grants = await loadStoreAccessGrants(user.id);
  if (grants.length === 0) redirect("/dashboard");

  const storeId =
    requestedStoreId && grants.some((g) => g.storeId === requestedStoreId) ? requestedStoreId : grants[0].storeId;
  if (!hasCapability(grants, storeId, CAPABILITIES.storeRead)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
        No tienes acceso a esta tienda.
      </div>
    );
  }
  const canEdit = hasCapability(grants, storeId, CAPABILITIES.productsManage);

  const [variants, total, missing, latestOrder] = await Promise.all([
    prisma.productVariant.findMany({
      where: { storeId, ...(showAll ? {} : { cost: null }) },
      orderBy: [{ product: { title: "asc" } }, { title: "asc" }],
      take: 500,
      select: {
        id: true,
        title: true,
        sku: true,
        price: true,
        cost: true,
        product: { select: { id: true, title: true } },
      },
    }),
    prisma.productVariant.count({ where: { storeId } }),
    prisma.productVariant.count({ where: { storeId, cost: null } }),
    prisma.order.findFirst({ where: { storeId }, orderBy: { placedAt: "desc" }, select: { currency: true } }),
  ]);

  const rows: CostRow[] = variants.map((v) => ({
    variantId: v.id,
    productId: v.product.id,
    productTitle: v.product.title,
    variantTitle: v.title ?? "Única",
    sku: v.sku,
    price: v.price ? Number(v.price) : 0,
    cost: v.cost ? v.cost.toNumber() : null,
  }));

  const q = `?store=${storeId}`;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <PageHeader
        eyebrow="Producto y Oferta · costos"
        title="Costos por variante"
        subtitle="Lo que te cuesta cada unidad (producto + envío del proveedor). Con esto EcomOS calcula tu utilidad real."
        action={
          <span className="rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-medium text-white">
            {total - missing} de {total} con costo
          </span>
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Link
          href={`/dashboard/products/costos${q}`}
          className={`rounded-full px-3 py-1 ${!showAll ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600"}`}
        >
          Sin costo · {missing}
        </Link>
        <Link
          href={`/dashboard/products/costos${q}&todos=1`}
          className={`rounded-full px-3 py-1 ${showAll ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600"}`}
        >
          Todas · {total}
        </Link>
        <span className="text-neutral-400">
          Si cargas “Costo por artículo” en Shopify, EcomOS lo trae solo en la próxima sincronización.
        </span>
      </div>

      {!canEdit && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          Tu rol puede ver los costos pero no cambiarlos.
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState title={showAll ? "No hay variantes" : "Todas las variantes tienen costo"}>
          {showAll
            ? "Conecta y sincroniza una tienda de Shopify para traer el catálogo."
            : "La utilidad de Finanzas y del brief ya usa costos reales."}
        </EmptyState>
      ) : (
        <BulkCostEditor storeId={storeId} rows={rows} currency={latestOrder?.currency ?? "USD"} canEdit={canEdit} />
      )}
      {rows.length === 500 && <p className="text-[11px] text-neutral-400">Mostrando las primeras 500 variantes.</p>}
    </div>
  );
}
