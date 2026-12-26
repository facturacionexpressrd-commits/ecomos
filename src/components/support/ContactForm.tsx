"use client";

import { useRef, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { CONTACT_TOPICS } from "@/lib/support/contact";

const field = "mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-base text-neutral-900";
const label = "block text-sm font-medium text-neutral-800";

export function ContactForm({ storeId }: { storeId: string }) {
  const t = useT();
  const submissionId = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(form: HTMLFormElement) {
    setBusy(true);
    setError(null);
    submissionId.current ??= crypto.randomUUID();
    try {
      const res = await fetch("/api/support/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), storeId, submissionId: submissionId.current }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) setSent(true);
      else setError(data.error ?? t("contact.err.fail"));
    } catch {
      setError(t("contact.err.fail"));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div role="status" className="mt-8 rounded-xl border border-emerald-200 bg-emerald-50 p-5">
        <p className="font-semibold text-emerald-900">{t("contact.sentTitle")}</p>
        <p className="mt-1 text-sm text-emerald-900">{t("contact.sentBody")}</p>
      </div>
    );
  }

  return (
    <form
      className="mt-8 space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(e.currentTarget);
      }}
    >
      <label className={label}>
        {t("contact.name")}
        <input name="name" autoComplete="name" required minLength={2} maxLength={80} className={field} />
      </label>
      <label className={label}>
        {t("contact.email")}
        <input name="email" type="email" autoComplete="email" required maxLength={200} className={field} />
      </label>
      <label className={label}>
        {t("contact.topic")}
        <select name="topic" className={field}>
          {CONTACT_TOPICS.map((v) => (
            <option key={v} value={v}>
              {t(`contact.topic.${v}`)}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        {t("contact.order")}
        <input name="orderNumber" inputMode="numeric" placeholder="#1031" maxLength={12} className={field} />
      </label>
      <label className={label}>
        {t("contact.message")}
        <textarea name="message" required minLength={5} maxLength={4000} rows={6} className={field} />
      </label>
      {/* Trampa para bots: fuera de la vista, del teclado y de los lectores de pantalla. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <input name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button disabled={busy} className="w-full rounded-lg bg-neutral-900 px-4 py-3 text-base font-semibold text-white disabled:opacity-50">
        {busy ? t("contact.sending") : t("contact.send")}
      </button>
      <p className="text-xs text-neutral-500">
        {t("contact.privacy")}{" "}
        <a href="/privacy" className="underline">
          {t("contact.privacyLink")}
        </a>
      </p>
    </form>
  );
}
