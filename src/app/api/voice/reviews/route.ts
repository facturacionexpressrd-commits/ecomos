import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createClient } from "@/lib/supabase/server";
import { loadStoreAccessGrants, hasCapability, CAPABILITIES } from "@/lib/auth/capabilities";
import { matchProduct, parseReviewsCsv } from "@/lib/voice/reviews";

// Importa reseñas desde un CSV (Judge.me, Loox, Stamped…). Reimportar el mismo archivo no duplica
// (único por tienda + fuente + id). No se guardan correos. products:manage.

const MAX_REVIEWS = 2000;
const SOURCES = new Set(["judgeme", "loox", "stamped", "shopify", "csv"]);

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const input = (await req.json().catch(() => ({}))) as { storeId?: unknown; csv?: unknown; source?: unknown };
  const storeId = typeof input.storeId === "string" ? input.storeId : null;
  const csv = typeof input.csv === "string" ? input.csv : "";
  const source = typeof input.source === "string" && SOURCES.has(input.source) ? input.source : "csv";
  if (!storeId || !csv.trim()) return NextResponse.json({ error: "Pega el contenido del CSV" }, { status: 400 });
  if (csv.length > 3_000_000) return NextResponse.json({ error: "Archivo demasiado grande (máx. 3 MB)" }, { status: 400 });

  const grants = await loadStoreAccessGrants(user.id);
  if (!hasCapability(grants, storeId, CAPABILITIES.productsManage)) return NextResponse.json({ error: "Access denied" }, { status: 403 });

  const { reviews, skipped, missingBody } = parseReviewsCsv(csv);
  if (missingBody) return NextResponse.json({ error: "No encontré una columna con el texto de la reseña (body, review, content…)" }, { status: 400 });
  if (!reviews.length) return NextResponse.json({ error: "No hay reseñas con texto en el archivo" }, { status: 400 });
  if (reviews.length > MAX_REVIEWS) return NextResponse.json({ error: `Máximo ${MAX_REVIEWS} reseñas por carga` }, { status: 400 });

  const [store, products] = await Promise.all([
    prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { organizationId: true } }),
    prisma.product.findMany({ where: { storeId }, select: { id: true, title: true, raw: true } }),
  ]);
  const catalog = products.map((p) => {
    const h = p.raw && typeof p.raw === "object" ? (p.raw as { handle?: unknown }).handle : null;
    return { id: p.id, title: p.title, handle: typeof h === "string" ? h : null };
  });

  const result = await prisma.customerReview.createMany({
    data: reviews.map((r) => ({
      storeId,
      source,
      externalId: r.externalId,
      rating: r.rating,
      title: r.title,
      body: r.body,
      authorName: r.authorName,
      productRef: r.productRef,
      productId: matchProduct(r.productRef, catalog),
      reviewedAt: r.reviewedAt,
    })),
    skipDuplicates: true,
  });
  await prisma.auditLog.create({
    data: { organizationId: store.organizationId, storeId, userId: user.id, action: "reviews.imported", metadata: { count: result.count, source } },
  });
  return NextResponse.json({ ok: true, imported: result.count, duplicates: reviews.length - result.count, skipped });
}
