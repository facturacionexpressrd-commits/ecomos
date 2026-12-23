"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";

async function call(url: string, method: string, payload: Record<string, unknown>) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = (await res.json().catch(() => ({}))) as { error?: string; classified?: number };
  if (!res.ok) throw new Error(data.error ?? "");
  return data;
}

const input = "rounded-md border border-neutral-200 bg-white p-2 text-sm";

export function AddCompetitorForm({ storeId }: { storeId: string }) {
  const router = useRouter();
  const t = useT();
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [facebookPage, setFacebookPage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-2 sm:grid-cols-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await call("/api/competitors", "POST", { storeId, name, website, facebookPage });
          setName("");
          setWebsite("");
          setFacebookPage("");
          router.refresh();
        } catch (err) {
          setError((err instanceof Error && err.message) || t("comp.saveFail"));
        } finally {
          setBusy(false);
        }
      }}
    >
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("comp.name")} className={input} required />
      <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder={t("comp.webOptional")} className={input} />
      <input value={facebookPage} onChange={(e) => setFacebookPage(e.target.value)} placeholder={t("comp.fbOptional")} className={input} />
      <button disabled={busy} className="rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">{t("comp.add")}</button>
      {error && <p className="text-sm text-red-600 sm:col-span-4">{error}</p>}
    </form>
  );
}

export function AddAdForm({ storeId, competitorId }: { storeId: string; competitorId: string }) {
  const router = useRouter();
  const t = useT();
  const [f, setF] = useState({ hook: "", adUrl: "", offer: "", format: "video", platform: "meta", firstSeen: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form
      className="mt-3 grid gap-2 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await call("/api/competitors/ads", "POST", { storeId, competitorId, ...f });
          setF({ ...f, hook: "", adUrl: "", offer: "", firstSeen: "" });
          router.refresh();
        } catch (err) {
          setError((err instanceof Error && err.message) || t("comp.saveFail"));
        } finally {
          setBusy(false);
        }
      }}
    >
      <textarea value={f.hook} onChange={set("hook")} placeholder={t("comp.hook")} rows={2} className={`${input} sm:col-span-2`} required />
      <input value={f.adUrl} onChange={set("adUrl")} placeholder={t("comp.adUrl")} className={input} />
      <input value={f.offer} onChange={set("offer")} placeholder={t("comp.offer")} className={input} />
      <select value={f.platform} onChange={set("platform")} className={input}>
        <option value="meta">Meta</option>
        <option value="tiktok">TikTok</option>
        <option value="google">Google</option>
      </select>
      <select value={f.format} onChange={set("format")} className={input}>
        <option value="video">Video</option>
        <option value="ugc">UGC</option>
        <option value="imagen">{t("comp.image")}</option>
        <option value="carrusel">{t("comp.carousel")}</option>
      </select>
      <label className="flex items-center gap-2 text-xs text-neutral-600">
        {t("comp.since")}
        <input type="date" value={f.firstSeen} onChange={set("firstSeen")} className={input} />
      </label>
      <button disabled={busy} className="rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">{t("comp.saveAd")}</button>
      {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
    </form>
  );
}

export function RowAction({ url, method, payload, label, confirmLabel }: { url: string; method: string; payload: Record<string, unknown>; label: string; confirmLabel?: string }) {
  const router = useRouter();
  const t = useT();
  const [armed, setArmed] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (confirmLabel && !armed) return setArmed(true);
        await call(url, method, payload).catch(() => null);
        setArmed(false);
        router.refresh();
      }}
      className="text-xs text-neutral-500 hover:text-neutral-900"
    >
      {armed ? confirmLabel : label}
    </button>
  );
}

export function ClassifyButton({ storeId, pending }: { storeId: string; pending: number }) {
  const router = useRouter();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (pending === 0) return null;
  return (
    <div className="flex items-center gap-2">
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const d = await call("/api/competitors/angles", "POST", { storeId });
            setMsg(t("comp.classified", { count: d.classified ?? 0 }));
            router.refresh();
          } catch (err) {
            setMsg((err instanceof Error && err.message) || t("comp.fail"));
          } finally {
            setBusy(false);
          }
        }}
        className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
      >
        {busy ? t("comp.classifying") : t("comp.classify", { count: pending })}
      </button>
      {msg && <span className="text-xs text-neutral-500">{msg}</span>}
    </div>
  );
}
