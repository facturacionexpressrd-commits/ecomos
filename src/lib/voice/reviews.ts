import { createHash } from "node:crypto";

// Importación de reseñas desde un CSV exportado de la app de reseñas (Judge.me, Loox, Stamped,
// Shopify Product Reviews) o hecho a mano. Se detectan columnas por nombre. Los correos de los
// clientes NO se guardan. Puro; probado en tests/voice.test.ts.

export type ParsedReview = {
  externalId: string;
  rating: number | null;
  title: string | null;
  body: string;
  authorName: string | null;
  productRef: string | null;
  reviewedAt: Date | null;
};

/** Parser CSV con comillas, comas y saltos de línea dentro de campos. Detecta , ; o tab. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delim = [",", ";", "\t"].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const COLS = {
  body: ["body", "review", "content", "review_body", "text", "comment", "reseña", "resena", "comentario"],
  rating: ["rating", "stars", "score", "estrellas", "calificacion", "calificación"],
  title: ["title", "review_title", "titulo", "título"],
  author: ["reviewer_name", "author", "name", "nickname", "full_name", "customer_name", "nombre"],
  product: ["product_handle", "handle", "product", "product_title", "producto"],
  date: ["review_date", "date", "created_at", "fecha", "published_at"],
  id: ["id", "review_id"],
};

export function parseReviewsCsv(text: string): { reviews: ParsedReview[]; skipped: number; missingBody: boolean } {
  const rows = parseCsv(text);
  if (rows.length < 2) return { reviews: [], skipped: 0, missingBody: rows.length === 0 };
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const idx = (names: string[]) => header.findIndex((h) => names.includes(h));
  const at = { body: idx(COLS.body), rating: idx(COLS.rating), title: idx(COLS.title), author: idx(COLS.author), product: idx(COLS.product), date: idx(COLS.date), id: idx(COLS.id) };
  if (at.body < 0) return { reviews: [], skipped: rows.length - 1, missingBody: true };

  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  const reviews: ParsedReview[] = [];
  let skipped = 0;
  for (const r of rows.slice(1)) {
    const body = get(r, at.body).slice(0, 5000);
    if (body.length < 2) {
      skipped++;
      continue;
    }
    const ratingNum = Number(get(r, at.rating).replace(",", "."));
    const rating = Number.isFinite(ratingNum) && ratingNum >= 1 && ratingNum <= 5 ? Math.round(ratingNum) : null;
    const dateRaw = get(r, at.date);
    const parsedDate = dateRaw ? new Date(dateRaw) : null;
    const reviewedAt = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;
    const author = get(r, at.author) || null;
    const id = get(r, at.id);
    reviews.push({
      externalId: id || createHash("sha256").update(`${body}|${dateRaw}|${author ?? ""}`).digest("hex").slice(0, 32),
      rating,
      title: get(r, at.title) || null,
      body,
      authorName: author ? author.slice(0, 80) : null,
      productRef: get(r, at.product) || null,
      reviewedAt,
    });
  }
  return { reviews, skipped, missingBody: false };
}

/** Empareja la referencia del CSV con un producto por handle o por título (sin mayúsculas). */
export function matchProduct(ref: string | null, products: { id: string; title: string; handle: string | null }[]): string | null {
  if (!ref) return null;
  const k = ref.trim().toLowerCase();
  return products.find((p) => p.handle?.toLowerCase() === k)?.id ?? products.find((p) => p.title.trim().toLowerCase() === k)?.id ?? null;
}
