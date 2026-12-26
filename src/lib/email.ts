import { reportError } from "@/lib/alerts";

// Resend's shared dev sender — works with no domain setup, but Resend restricts it to your own
// verified account email as the recipient. Add a verified domain and set EMAIL_FROM to send to
// real users; until then this exists so the app degrades to "works for you" not "works for no one".
const DEFAULT_FROM = "EcomOS <onboarding@resend.dev>";

/**
 * Cambia solo el nombre visible del remitente. El nombre lo escribe la tienda: se le quita todo lo
 * que podría alterar la cabecera (comillas, <>, saltos de línea). Si no queda nada, no cambia.
 */
export function withSenderName(from: string, name?: string): string {
  const clean = (name ?? "").replace(/["<>\\\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!clean) return from;
  const address = from.match(/<([^>]+)>/)?.[1] ?? from;
  return `"${clean}" <${address.trim()}>`;
}

export type EmailResult = { sent: boolean; reason?: string };

/**
 * Sends one email via Resend's REST API. Never throws: a failed or unconfigured send is reported
 * and returned as `{ sent: false }` so a notification/invite flow can decide whether to still
 * record the in-app side of things rather than fail the whole request over an email hiccup.
 */
export async function sendEmail(input: {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  /** Nombre visible del remitente. La dirección sigue siendo la de EMAIL_FROM. */
  fromName?: string;
}): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.log(`[email] RESEND_API_KEY not set — would have sent "${input.subject}" to ${input.to}`);
    return { sent: false, reason: "not_configured" };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: withSenderName(process.env.EMAIL_FROM || DEFAULT_FROM, input.fromName),
        to: input.to,
        subject: input.subject,
        html: input.html,
        ...(input.replyTo ? { reply_to: input.replyTo } : {}),
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      await reportError(new Error(`Resend ${res.status}: ${body.slice(0, 300)}`), { where: "sendEmail" });
      return { sent: false, reason: `http_${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    await reportError(err, { where: "sendEmail" });
    return { sent: false, reason: "network_error" };
  }
}

const escapeText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * true si se puede escribir a clientes: hace falta un dominio verificado. El remitente de prueba de
 * Resend solo entrega al correo dueño de la cuenta.
 */
export function canEmailCustomers(env: { RESEND_API_KEY?: string; EMAIL_FROM?: string } = process.env as never): boolean {
  return !!env.RESEND_API_KEY && !!env.EMAIL_FROM && !/@resend\.dev\b/i.test(env.EMAIL_FROM);
}

/** Shared visual frame every transactional email uses, so the app has one consistent look. */
export function emailLayout(bodyHtml: string, opts: { brand?: string; footer?: string } = {}): string {
  return `
    <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
      <p style="font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: #e7b158; margin: 0 0 12px;">${escapeText(opts.brand ?? "EcomOS")}</p>
      ${bodyHtml}
      <p style="color: #8a8a8a; font-size: 12px; margin-top: 32px; border-top: 1px solid #e5e5e5; padding-top: 16px;">
        ${escapeText(opts.footer ?? "You're receiving this because of activity on your EcomOS account.")}
      </p>
    </div>
  `;
}
