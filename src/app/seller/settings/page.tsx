"use client";

import { useState } from "react";
import { useSeller } from "@/components/seller/SellerGate";
import { updateStore } from "@/lib/seller/client";
import { num } from "@/lib/seller/format";

const input = "mt-1 h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm";
const STATUS: Record<string, string> = { pending: "در انتظار تأیید", approved: "تأییدشده", rejected: "ردشده", suspended: "معلق" };

export default function SellerSettings() {
  const { seller, client } = useSeller();
  const [shop, setShop] = useState(seller.shop_name);
  const [description, setDescription] = useState(seller.description ?? "");
  const [city, setCity] = useState(seller.city ?? "");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setOk(false); setBusy(true);
    const r = await updateStore(client, seller.id, { shop_name: shop, description, city, phone });
    setBusy(false);
    if (r.ok) setOk(true); else setErr(r.message);
  };
  return (
    <div className="max-w-xl">
      <h1 className="mb-4 text-2xl font-bold">تنظیمات فروشگاه</h1>
      <dl className="mb-6 grid grid-cols-2 gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">
        <div><dt className="text-xs text-[var(--secondary)]">وضعیت فروشگاه</dt><dd className="font-semibold">{STATUS[seller.status] ?? seller.status}</dd></div>
        <div><dt className="text-xs text-[var(--secondary)]">کمیسیون</dt><dd className="font-semibold">{num(seller.commission_pct)}٪</dd></div>
        <div className="col-span-2 text-xs text-[var(--secondary)]">وضعیت و کمیسیون فقط توسط مدیر تغییر می‌کند.</div>
      </dl>
      <form onSubmit={save} className="space-y-4">
        {err && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{err}</p>}
        {ok && <p role="status" className="rounded-xl border border-green-300 bg-green-50 p-3 text-sm text-green-900">ذخیره شد.</p>}
        <label className="block text-sm">نام فروشگاه<input className={input} value={shop} onChange={(e) => setShop(e.target.value)} maxLength={80} /></label>
        <label className="block text-sm">توضیحات<textarea className={`${input} h-24 py-2`} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} /></label>
        <label className="block text-sm">شهر<input className={input} value={city} onChange={(e) => setCity(e.target.value)} /></label>
        <label className="block text-sm">تلفن <span className="text-xs text-[var(--secondary)]">(برای امنیت نمایش داده نمی‌شود؛ فقط در صورت پر کردن جایگزین می‌شود)</span><input dir="ltr" inputMode="tel" className={input} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <button type="submit" disabled={busy} className="btn btn-primary min-h-11 px-6 text-sm disabled:opacity-50">{busy ? "در حال ذخیره…" : "ذخیره"}</button>
      </form>
    </div>
  );
}
