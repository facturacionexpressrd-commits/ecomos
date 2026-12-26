// Formulario público de contacto (/contacto/<storeId>). Valida lo que llega de internet y decide si
// se acepta. Puro; probado en tests/contact.test.ts.

export const CONTACT_TOPICS = ["order", "return", "product", "other"] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export type ContactInput = {
  submissionId: string;
  name: string;
  email: string;
  topic: ContactTopic;
  /** Como lo guarda Shopify: "#1031". */
  orderName: string | null;
  message: string;
};

export type ContactError = "name" | "email" | "order" | "message" | "invalid";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, max) : "");

export function parseContact(raw: unknown): { ok: true; value: ContactInput } | { ok: false; error: ContactError } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "invalid" };
  const o = raw as Record<string, unknown>;

  // El id lo crea el navegador una vez por formulario: reenviar o hacer doble clic no duplica.
  const submissionId = text(o.submissionId, 60);
  if (!/^[0-9a-f-]{36}$/i.test(submissionId)) return { ok: false, error: "invalid" };

  // Una sola línea: el nombre va en el borrador y en la bandeja.
  const name = text(o.name, 80).replace(/\s+/g, " ");
  if (name.length < 2) return { ok: false, error: "name" };
  const email = text(o.email, 200).toLowerCase();
  if (!/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]{2,}$/.test(email)) return { ok: false, error: "email" };

  const order = text(o.orderNumber, 20).replace(/^#\s*/, "");
  if (order && !/^\d{3,8}$/.test(order)) return { ok: false, error: "order" };
  const message = text(o.message, 4000);
  if (message.length < 5) return { ok: false, error: "message" };

  return {
    ok: true,
    value: {
      submissionId,
      name,
      email,
      topic: CONTACT_TOPICS.find((t) => t === o.topic) ?? "other",
      orderName: order ? `#${order}` : null,
      message,
    },
  };
}

/** Campo invisible para personas: si viene lleno, lo llenó un programa. */
export const isBot = (raw: unknown) => !!raw && typeof raw === "object" && !!text((raw as Record<string, unknown>).website, 200);

/** Cada mensaje llama a Claude y puede avisar al equipo: topes por correo y por tienda. */
export const CONTACT_LIMITS = { perEmailHour: 5, perStoreTenMinutes: 20, perStoreDay: 200 };

export function overContactLimit(used: { emailHour: number; storeTenMinutes: number; storeDay: number }): boolean {
  return (
    used.emailHour >= CONTACT_LIMITS.perEmailHour ||
    used.storeTenMinutes >= CONTACT_LIMITS.perStoreTenMinutes ||
    used.storeDay >= CONTACT_LIMITS.perStoreDay
  );
}

/** Nombre para clientes; null si la tienda todavía se llama como su dirección interna de Shopify. */
export function publicStoreName(name: string): string | null {
  const n = name.trim();
  return !n || /\.myshopify\.com$/i.test(n) ? null : n;
}

/** Abre el correo del usuario con la respuesta lista (para cuando EcomOS aún no puede enviar). */
export function mailtoLink(to: string, subject: string, body: string): string {
  const s = /^re:/i.test(subject) ? subject : `Re: ${subject}`;
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(s)}&body=${encodeURIComponent(body)}`;
}
