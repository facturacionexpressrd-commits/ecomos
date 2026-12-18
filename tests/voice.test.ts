import { describe, expect, it } from "vitest";
import { matchProduct, parseCsv, parseReviewsCsv } from "@/lib/voice/reviews";
import { parseInsight, verifyInsight, buildVoicePrompt } from "@/lib/voice/analyze";
import { parseSpendCsv, spendByChannel } from "@/lib/finance/ad-spend";
import { daysRunning, metaAdLibraryUrl, normalizeUrl, parseAngles } from "@/lib/competitors/links";

describe("CSV de reseñas", () => {
  it("lee comillas, comas y saltos de línea", () => {
    expect(parseCsv('a,b\n"hola, ""tú""\nlinea",2\n')).toEqual([["a", "b"], ['hola, "tú"\nlinea', "2"]]);
  });
  it("detecta columnas de Judge.me e ignora correos", () => {
    const csv = 'title,body,rating,review_date,reviewer_name,reviewer_email,product_handle\nTop,"Me encantó, llegó rápido",5,2026-12-01,Ana,ana@x.com,gorra-negra\n,,4,2026-12-02,Luis,l@x.com,gorra\n';
    const r = parseReviewsCsv(csv);
    expect(r.reviews).toHaveLength(1);
    expect(r.skipped).toBe(1);
    expect(r.reviews[0]).toMatchObject({ rating: 5, body: "Me encantó, llegó rápido", authorName: "Ana", productRef: "gorra-negra" });
    expect(JSON.stringify(r.reviews)).not.toContain("ana@x.com");
  });
  it("mismo contenido → mismo id (reimportar no duplica)", () => {
    const csv = "body,rating\nGenial,5\n";
    expect(parseReviewsCsv(csv).reviews[0].externalId).toBe(parseReviewsCsv(csv).reviews[0].externalId);
  });
  it("sin columna de texto avisa", () => {
    expect(parseReviewsCsv("rating,date\n5,2026-01-01\n").missingBody).toBe(true);
  });
  it("empareja por handle o título", () => {
    const cat = [{ id: "1", title: "Gorra Negra", handle: "gorra-negra" }];
    expect(matchProduct("GORRA-NEGRA", cat)).toBe("1");
    expect(matchProduct("gorra negra", cat)).toBe("1");
    expect(matchProduct("otra", cat)).toBeNull();
  });
});

describe("análisis de voz", () => {
  const sources = [
    { kind: "reseña" as const, rating: 5, text: "La tela es suavecita y llegó en 3 días" },
    { kind: "soporte" as const, rating: null, text: "¿Tienen talla XL?" },
  ];
  it("descarta citas inventadas y topa conteos", () => {
    const parsed = parseInsight(`Aquí va: {"summary":"ok","praise":[{"theme":"Tela","count":9,"quote":"la tela es suavecita"},{"theme":"Precio","count":1,"quote":"el mejor precio"}],"complaints":[],"questions":[],"hooks":[{"hook":"Suavecita de verdad","angle":"calidad","basedOn":"Tela"}]}`)!;
    const v = verifyInsight(parsed, sources);
    expect(v.praise[0]).toMatchObject({ quote: "la tela es suavecita", count: 2 });
    expect(v.praise[1].quote).toBeNull();
    expect(v.hooks).toHaveLength(1);
  });
  it("JSON roto → null", () => {
    expect(parseInsight("no hay json")).toBeNull();
  });
  it("el prompt exige citas exactas", () => {
    expect(buildVoicePrompt("30 Deep", sources)).toContain("COPIADO EXACTAMENTE");
  });
});

describe("pauta de otros canales", () => {
  it("lee CSV con encabezado, fechas y decimales locales", () => {
    const r = parseSpendCsv("Día,Costo,Conversiones\n2026-12-15,42.50,3\n16/12/2026;1.234,56;2\nbasura,x\n", "tiktok");
    expect(r.rows).toEqual([
      { channel: "tiktok", date: "2026-12-15", spend: 42.5, conversions: 3, revenue: null },
      { channel: "tiktok", date: "2026-12-16", spend: 1234.56, conversions: 2, revenue: null },
    ]);
    expect(r.bad).toEqual([4]);
  });
  it("suma por canal con Meta primero", () => {
    expect(spendByChannel([{ channel: "tiktok", spend: 5 }, { channel: "meta", spend: 1 }, { channel: "tiktok", spend: 2.5 }])).toEqual([
      { channel: "meta", spend: 1 },
      { channel: "tiktok", spend: 7.5 },
    ]);
  });
});

describe("competidores", () => {
  it("normaliza URLs y rechaza basura", () => {
    expect(normalizeUrl("tienda.com")).toBe("https://tienda.com/");
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("hola")).toBeNull();
  });
  it("enlace a la biblioteca de Meta y días activos", () => {
    expect(metaAdLibraryUrl("Mi Marca")).toContain("q=Mi+Marca");
    expect(daysRunning(new Date("2026-11-18T00:00:00Z"), new Date("2026-12-18T12:00:00Z"))).toBe(30);
  });
  it("solo acepta ángulos de la lista e ids conocidos", () => {
    const m = parseAngles('{"angles":[{"id":"a","angle":"prueba social"},{"id":"b","angle":"inventado"},{"id":"z","angle":"regalo"}]}', new Set(["a", "b"]));
    expect(Array.from(m.entries())).toEqual([["a", "prueba social"]]);
  });
});
