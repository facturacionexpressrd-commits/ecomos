"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { landedCost } from "@/lib/purchasing/purchases";

const input = "rounded-md border border-neutral-200 bg-white p-2 text-sm text-neutral-900";
const primary = "rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50";
const secondary = "rounded-md border border-neutral-200 px-3 py-1.5 text-xs text-neutral-700 disabled:opacity-50";
const label = "flex flex-col gap-1 text-xs text-neutral-600";

/** Llama a una ruta, refresca la página si salió bien y guarda el error si no. */
function useCall() {
  const router = useRouter();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function call(url: string, method: "POST" | "DELETE", payload: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? t("buy.err.fail"));
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError(t("buy.err.fail"));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, call };
}

const ErrorText = ({ children }: { children: string | null }) =>
  children ? (
    <p role="alert" className="w-full text-xs text-red-600">
      {children}
    </p>
  ) : null;

export function VendorForm({ storeId }: { storeId: string }) {
  const t = useT();
  const { busy, error, call } = useCall();
  const empty = { name: "", contactName: "", email: "", phone: "", leadTimeDays: "", notes: "" };
  const [f, setF] = useState(empty);
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form
      className="grid gap-3 sm:grid-cols-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await call("/api/purchasing/vendors", "POST", { storeId, ...f })) setF(empty);
      }}
    >
      <label className={label}>{t("buy.vendor.name")}<input required maxLength={100} value={f.name} onChange={set("name")} className={input} /></label>
      <label className={label}>{t("buy.vendor.contact")}<input maxLength={100} value={f.contactName} onChange={set("contactName")} className={input} /></label>
      <label className={label}>{t("buy.vendor.email")}<input type="email" maxLength={200} value={f.email} onChange={set("email")} className={input} /></label>
      <label className={label}>{t("buy.vendor.phone")}<input maxLength={40} value={f.phone} onChange={set("phone")} className={input} /></label>
      <label className={label}>{t("buy.vendor.lead")}<input type="number" min={0} max={365} value={f.leadTimeDays} onChange={set("leadTimeDays")} className={input} /></label>
      <label className={label}>{t("buy.notes")}<input maxLength={1000} value={f.notes} onChange={set("notes")} className={input} /></label>
      <div className="sm:col-span-3">
        <button disabled={busy} className={primary}>{t("buy.vendor.add")}</button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

export function ArchiveVendorButton({ storeId, id }: { storeId: string; id: string }) {
  const t = useT();
  const { busy, error, call } = useCall();
  return (
    <>
      <button disabled={busy} onClick={() => call("/api/purchasing/vendors", "DELETE", { storeId, id })} className={secondary}>{t("buy.vendor.archive")}</button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}

type Line = { key: number; variantId: string; quantity: string; unitCost: string };

export function PurchaseForm({
  storeId,
  vendors,
  variants,
  suggestions,
}: {
  storeId: string;
  vendors: { id: string; name: string }[];
  variants: { id: string; label: string; cost: number | null }[];
  suggestions: { variantId: string; quantity: number; cost: number | null }[];
}) {
  const t = useT();
  const { busy, error, call } = useCall();
  const [key, setKey] = useState(1);
  const blank = (k: number): Line => ({ key: k, variantId: "", quantity: "", unitCost: "" });
  const [vendorId, setVendorId] = useState(vendors[0]?.id ?? "");
  const [lines, setLines] = useState<Line[]>([blank(0)]);
  const [shippingCost, setShippingCost] = useState("");
  const [expectedAt, setExpectedAt] = useState("");
  const [notes, setNotes] = useState("");
  const patch = (k: number, p: Partial<Line>) => setLines(lines.map((l) => (l.key === k ? { ...l, ...p } : l)));
  const total = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitCost) || 0), 0) + (Number(shippingCost) || 0);
  const cost = (n: number | null) => (n === null ? "" : String(n));

  return (
    <form
      className="mt-3 flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const items = lines.map(({ variantId, quantity, unitCost }) => ({ variantId, quantity, unitCost }));
        // Un proveedor archivado mientras el formulario estaba abierto: se usa el primero disponible.
        const vendor = vendors.some((v) => v.id === vendorId) ? vendorId : (vendors[0]?.id ?? "");
        if (await call("/api/purchasing/orders", "POST", { storeId, vendorId: vendor, items, shippingCost, expectedAt, notes })) {
          setLines([blank(key)]);
          setKey(key + 1);
          setShippingCost("");
          setExpectedAt("");
          setNotes("");
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={label}>
          {t("buy.vendor.label")}
          <select value={vendorId} onChange={(e) => setVendorId(e.target.value)} className={input}>
            {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </label>
        <label className={label}>{t("buy.shippingCost")}<input type="number" min={0} step="0.01" value={shippingCost} onChange={(e) => setShippingCost(e.target.value)} placeholder="0.00" className={input} /></label>
        <label className={label}>{t("buy.expectedAt")}<input type="date" value={expectedAt} onChange={(e) => setExpectedAt(e.target.value)} className={input} /></label>
      </div>

      {lines.map((l) => (
        <div key={l.key} className="flex flex-wrap items-end gap-2">
          <label className={`${label} min-w-52 flex-1`}>
            {t("buy.col.item")}
            <select
              required
              value={l.variantId}
              onChange={(e) => {
                const v = variants.find((x) => x.id === e.target.value);
                patch(l.key, { variantId: e.target.value, unitCost: cost(v?.cost ?? null) });
              }}
              className={input}
            >
              <option value="">{t("buy.pick")}</option>
              {variants.filter((v) => v.id === l.variantId || !lines.some((x) => x.variantId === v.id)).map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
            </select>
          </label>
          <label className={`${label} w-24`}>{t("buy.quantity")}<input required type="number" min={1} step={1} value={l.quantity} onChange={(e) => patch(l.key, { quantity: e.target.value })} className={input} /></label>
          <label className={`${label} w-28`}>{t("buy.unitCost")}<input required type="number" min={0} step="0.01" value={l.unitCost} onChange={(e) => patch(l.key, { unitCost: e.target.value })} className={input} /></label>
          {lines.length > 1 && <button type="button" onClick={() => setLines(lines.filter((x) => x.key !== l.key))} className={`${secondary} mb-1`}>{t("buy.remove")}</button>}
        </div>
      ))}

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={lines.length >= 100} onClick={() => { setLines([...lines, blank(key)]); setKey(key + 1); }} className={secondary}>{t("buy.addLine")}</button>
        {suggestions.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setLines(suggestions.map((s, i) => ({ key: key + i, variantId: s.variantId, quantity: String(s.quantity), unitCost: cost(s.cost) })));
              setKey(key + suggestions.length);
            }}
            className={secondary}
          >
            {t("buy.useSuggestions", { count: suggestions.length })}
          </button>
        )}
      </div>
      <label className={label}>{t("buy.notes")}<input maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} className={input} /></label>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={busy} className={primary}>{busy ? t("common.saving") : t("buy.save")}</button>
        <span className="font-mono text-sm text-neutral-900">{t("buy.total")} {total.toFixed(2)}</span>
        <span className="text-xs text-neutral-500">{t("buy.saveNote")}</span>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

export function ReceivePanel({
  storeId,
  purchaseId,
  canManage,
  canCancel,
  shippingCost,
  units,
  locale,
  currency,
  items,
}: {
  storeId: string;
  purchaseId: string;
  canManage: boolean;
  canCancel: boolean;
  shippingCost: number;
  units: number;
  locale: string;
  currency: string;
  items: { id: string; title: string; quantity: number; received: number; unitCost: number }[];
}) {
  const t = useT();
  const { busy, error, call } = useCall();
  const [arrived, setArrived] = useState<Record<string, string>>({});
  const [updateCosts, setUpdateCosts] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const money = new Intl.NumberFormat(locale, { style: "currency", currency });
  const url = `/api/purchasing/orders/${purchaseId}`;
  const any = Object.values(arrived).some((v) => Number(v) > 0);

  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-[0.12em] text-neutral-500">
              <th className="py-1 font-medium">{t("buy.col.item")}</th>
              <th className="px-2 py-1 text-right font-medium">{t("buy.unitCost")}</th>
              <th className="px-2 py-1 text-right font-medium">{t("buy.landed")}</th>
              <th className="px-2 py-1 text-right font-medium">{t("buy.col.received")}</th>
              {canManage && <th className="py-1 text-right font-medium">{t("buy.arrivedNow")}</th>}
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td className="py-1 text-neutral-900">{i.title}</td>
                <td className="px-2 py-1 text-right font-mono text-neutral-600">{money.format(i.unitCost)}</td>
                <td className="px-2 py-1 text-right font-mono text-neutral-600">{money.format(landedCost(i.unitCost, shippingCost, units))}</td>
                <td className="px-2 py-1 text-right font-mono text-neutral-600">{i.received}/{i.quantity}</td>
                {canManage && (
                  <td className="py-1 text-right">
                    <input
                      type="number"
                      min={0}
                      max={i.quantity - i.received}
                      step={1}
                      aria-label={`${t("buy.arrivedNow")}: ${i.title}`}
                      disabled={i.received >= i.quantity}
                      value={arrived[i.id] ?? ""}
                      onChange={(e) => setArrived({ ...arrived, [i.id]: e.target.value })}
                      className={`${input} w-20 text-right`}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canManage && (
        <>
          <label className="flex items-start gap-2 text-xs text-neutral-700">
            <input type="checkbox" checked={updateCosts} onChange={(e) => setUpdateCosts(e.target.checked)} className="mt-0.5" />
            {t("buy.updateCosts")}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              disabled={busy || !any}
              onClick={async () => {
                const list = Object.entries(arrived).map(([itemId, quantity]) => ({ itemId, quantity }));
                if (await call(url, "POST", { storeId, action: "receive", items: list, updateCosts })) setArrived({});
              }}
              className={primary}
            >
              {t("buy.receive")}
            </button>
            <button type="button" onClick={() => setArrived(Object.fromEntries(items.filter((i) => i.received < i.quantity).map((i) => [i.id, String(i.quantity - i.received)])))} className={secondary}>
              {t("buy.allArrived")}
            </button>
            {canCancel &&
              (confirming ? (
                <>
                  <button disabled={busy} onClick={() => call(url, "POST", { storeId, action: "cancel" })} className={`${secondary} text-red-700`}>{t("buy.confirmCancel")}</button>
                  <button type="button" onClick={() => setConfirming(false)} className="text-xs text-neutral-600">{t("common.back")}</button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirming(true)} className={secondary}>{t("buy.cancel")}</button>
              ))}
          </div>
          <p className="text-xs text-neutral-500">{t("buy.stockNote")}</p>
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function DispatchButton({ storeId, orderId }: { storeId: string; orderId: string }) {
  const t = useT();
  const { busy, error, call } = useCall();
  const [open, setOpen] = useState(false);
  const [carrier, setCarrier] = useState("");
  const [trackingNumber, setTracking] = useState("");
  if (!open) return <button onClick={() => setOpen(true)} className={secondary}>{t("buy.markShipped")}</button>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input value={carrier} onChange={(e) => setCarrier(e.target.value)} maxLength={60} placeholder={t("buy.carrier")} aria-label={t("buy.carrier")} className={`${input} w-32`} />
      <input value={trackingNumber} onChange={(e) => setTracking(e.target.value)} maxLength={100} placeholder={t("buy.tracking")} aria-label={t("buy.tracking")} className={`${input} w-40`} />
      <button disabled={busy} onClick={() => call("/api/purchasing/dispatch", "POST", { storeId, orderIds: [orderId], carrier, trackingNumber })} className={primary}>{t("buy.confirmShipped")}</button>
      <button type="button" onClick={() => setOpen(false)} className="text-xs text-neutral-600">{t("common.cancel")}</button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function MarkAllButton({ storeId, orderIds }: { storeId: string; orderIds: string[] }) {
  const t = useT();
  const { busy, error, call } = useCall();
  return (
    <div className="mt-3">
      <button disabled={busy} onClick={() => call("/api/purchasing/dispatch", "POST", { storeId, orderIds })} className={secondary}>{t("buy.markAll", { count: orderIds.length })}</button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
