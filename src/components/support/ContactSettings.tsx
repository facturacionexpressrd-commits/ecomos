"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";

// Enlace de la página de contacto y el nombre de la tienda que verán los clientes.
export function ContactSettings({ storeId, url, name, canEdit }: { storeId: string; url: string; name: string | null; canEdit: boolean }) {
  const router = useRouter();
  const t = useT();
  const [value, setValue] = useState(name ?? "");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/stores/name", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ storeId, name: value }) });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setMsg({ ok: res.ok, text: res.ok ? t("contact.nameSaved") : (data.error ?? t("support.fail")) });
      if (res.ok) router.refresh();
    } catch {
      setMsg({ ok: false, text: t("support.fail") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 break-all rounded bg-neutral-100 px-2 py-1 text-xs text-neutral-800">{url}</code>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(url).then(() => setCopied(true), () => setCopied(false));
          }}
          className="rounded-md border border-neutral-200 px-3 py-1 text-xs text-neutral-700"
        >
          {copied ? t("contact.copied") : t("contact.copy")}
        </button>
        <a href={url} target="_blank" rel="noreferrer" className="text-xs text-neutral-700 underline">
          {t("contact.open")}
        </a>
      </div>
      {!name && <p className="text-xs text-amber-800">{t("contact.nameMissing")}</p>}
      {canEdit && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-neutral-600">
            {t("contact.storeName")}
            <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={60} className="mt-1 block rounded-md border border-neutral-200 bg-white p-2 text-sm text-neutral-900" />
          </label>
          <button type="button" disabled={busy || value.trim().length < 2} onClick={save} className="rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
            {t("common.save")}
          </button>
          {msg && <p className={`text-xs ${msg.ok ? "text-lime-800" : "text-red-600"}`}>{msg.text}</p>}
        </div>
      )}
    </div>
  );
}
