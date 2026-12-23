// Compliance Agent: busca en título y descripción de cada producto frases que suelen causar
// rechazos de anuncios en Meta o reclamos. Reglas fijas; marca para revisar, no es asesoría legal.
// Pura; probada en tests/risk.test.ts.

import { plainText } from "@/lib/cro/checks";

export type ComplianceCode = "health_claim" | "counterfeit" | "absolute_guarantee" | "fake_endorsement";
export type ComplianceFinding = { code: ComplianceCode; match: string };

// Los límites van con \p{L} y no con \b: \b parte las palabras en las tildes y la ñ.
const rule = (source: string) => new RegExp(`(?<![\\p{L}\\d])(?:${source})(?![\\p{L}\\d])`, "iu");

const RULES: [ComplianceCode, RegExp][] = [
  ["health_claim", rule("cura|curan|cures?|sana enfermedades|elimina el acné|removes acne|baja de peso|lose weight|fda[ -]approved|aprobado por la fda")],
  ["counterfeit", rule("réplica|replica|imitación|imitacion|clon de|knock[ -]?off|calidad aaa|aaa quality|mirror quality")],
  ["absolute_guarantee", rule("100% garantizado|100% guaranteed|resultados garantizados|guaranteed results|sin riesgo|risk[ -]free")],
  ["fake_endorsement", rule("recomendado por médicos|doctor recommended|clínicamente probado|clinically proven")],
];

export function checkCompliance(p: { title: string; raw: unknown }): ComplianceFinding[] {
  const html =
    p.raw && typeof p.raw === "object" ? (p.raw as { descriptionHtml?: unknown }).descriptionHtml : undefined;
  const text = `${p.title}. ${typeof html === "string" ? plainText(html) : ""}`;
  return RULES.flatMap(([code, re]) => {
    const m = text.match(re);
    return m ? [{ code, match: m[0] }] : [];
  });
}
