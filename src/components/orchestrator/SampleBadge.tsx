// Etiqueta visible para módulos que todavía muestran datos de ejemplo. Regla del proyecto: la IA
// nunca presenta métricas sin respaldo como si fueran reales, así que lo decimos en pantalla.

export function SampleBadge({ label = "Datos de ejemplo" }: { label?: string }) {
  return (
    <span className="rounded-full border border-dashed border-neutral-300 bg-neutral-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-500">
      {label}
    </span>
  );
}
