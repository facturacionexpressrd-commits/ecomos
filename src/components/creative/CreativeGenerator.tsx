"use client";

// Genera 3 conceptos creativos para un producto con el endpoint existente
// /api/ai/creative/concepts (permiso ai:generate y cuota "ideas") y recarga la página.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Loader2 } from "lucide-react";

export function CreativeGenerator({
  storeId,
  products,
  canGenerate,
}: {
  storeId: string;
  products: { id: string; title: string }[];
  canGenerate: boolean;
}) {
  const router = useRouter();
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [audience, setAudience] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function generate() {
    if (!productId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/creative/concepts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, productId, targetAudience: audience.trim() || undefined }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(
          res.status === 429
            ? "Llegaste al límite de generaciones. Intenta más tarde."
            : res.status === 500 && body.error === "AI service not configured"
              ? "La IA no está configurada (falta ANTHROPIC_API_KEY)."
              : (body.error ?? `Error ${res.status}`)
        );
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      setError("Sin conexión. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  if (products.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-neutral-300 bg-white px-5 py-4 text-xs text-neutral-500">
        Sincroniza productos de Shopify para generar creativos.
      </p>
    );
  }

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
        Generar ideas · Creative Strategist + Hook Agent
      </p>
      <div className="flex flex-col gap-3 md:flex-row md:items-end">
        <label className="flex flex-1 flex-col gap-1 text-xs text-neutral-600">
          Producto
          <select
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-1 flex-col gap-1 text-xs text-neutral-600">
          Público (opcional)
          <input
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
            placeholder="p. ej. dueños de perros que botan mucho pelo"
            className="rounded-lg border border-neutral-200 px-3 py-2 text-sm text-neutral-900"
          />
        </label>
        <button
          type="button"
          onClick={generate}
          disabled={!canGenerate || busy}
          className="flex items-center justify-center gap-1.5 rounded-full bg-neutral-900 px-4 py-2 text-xs font-semibold text-lime-300 hover:bg-neutral-800 disabled:opacity-40"
        >
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
          {busy ? "Generando…" : "Generar 3 ideas"}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {!canGenerate && <p className="mt-2 text-[11px] text-neutral-400">Tu rol no puede generar con IA.</p>}
    </section>
  );
}
