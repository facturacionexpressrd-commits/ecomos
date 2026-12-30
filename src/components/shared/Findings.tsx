import type { Finding } from "@/lib/scan/scan";
import type { T } from "@/lib/i18n";

// Hallazgos de un escaneo web, cada uno con su fuente.
export function Findings({ items, t }: { items: Finding[]; t: T }) {
  if (items.length === 0) return <p className="text-sm text-neutral-600">{t("scan.none")}</p>;
  return (
    <ul className="divide-y divide-neutral-100">
      {items.map((f) => (
        <li key={`${f.url}-${f.title}`} className="py-3 text-sm">
          <p className="font-medium text-neutral-900">{f.title}</p>
          <p className="mt-1 text-neutral-700">{f.detail}</p>
          {f.idea && (
            <p className="mt-1 text-xs text-neutral-600">
              <span className="font-semibold">{t("scan.idea")}</span> {f.idea}
            </p>
          )}
          <a href={f.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 inline-block text-xs text-neutral-500 underline">
            {new URL(f.url).hostname.replace(/^www\./, "")}
          </a>
        </li>
      ))}
    </ul>
  );
}
