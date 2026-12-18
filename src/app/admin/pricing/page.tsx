"use client";

import { useCallback, useEffect, useState } from "react";
import { bulkPrice, listAdminProducts, listCategories, type AdminClient, type BulkPriceMode, type CategoryOption } from "@/lib/marketplace/admin-products-client";
import { CATALOG_UPDATED_EVENT } from "@/lib/catalog-storage";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

const client = () => getSupabase() as unknown as AdminClient | null;
const select = "mt-1 w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm bg-white text-right";
const input = "mt-1 w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm bg-white";

export default function AdminPricingPage() {
  const configured = isSupabaseConfigured();
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [discCat, setDiscCat] = useState("all");
  const [discPct, setDiscPct] = useState("10");
  const [upCat, setUpCat] = useState("all");
  const [upPct, setUpPct] = useState("10");
  const [count, setCount] = useState(0);
  const [cats, setCats] = useState<CategoryOption[]>([]);

  const refresh = useCallback(async () => {
    const [p, k] = await Promise.all([listAdminProducts(client()), listCategories(client())]);
    if (p.ok) setCount(p.products.length);
    if (k.ok) setCats(k.categories);
  }, []);
  useEffect(() => { if (configured) void refresh(); }, [configured, refresh]);

  if (!configured) {
    return (
      <div className="px-4 sm:px-6 py-8 max-w-3xl text-right" dir="rtl">
        <h1 className="text-2xl font-bold">تخفیف و قیمت</h1>
        <p role="alert" className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">این بخش فقط با دیتابیس Supabase کار می‌کند و این نسخه به Supabase وصل نیست؛ قیمتی روی مرورگر ذخیره نمی‌شود.</p>
      </div>
    );
  }

  const run = async (cat: string, mode: BulkPriceMode, pctText: string, done: string) => {
    if (busy) return;
    const pct = mode === "clear_discount" ? 0 : parseFloat(pctText.replace(",", "."));
    if (!Number.isFinite(pct)) { setMsg(""); setErr("درصد نامعتبر است."); return; }
    setBusy(true);
    setMsg("");
    setErr("");
    const r = await bulkPrice(client(), cat === "all" ? null : cat, mode, pct);
    setBusy(false);
    if (!r.ok) { setErr(r.message); return; }
    setMsg(`${done} (${r.variantsChanged} واریانت)`);
    window.dispatchEvent(new Event(CATALOG_UPDATED_EVENT));
    await refresh();
  };

  const Cats = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={select}>
      <option value="all">همه</option>
      {cats.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
    </select>
  );

  return (
    <div className="px-4 sm:px-6 py-8 max-w-3xl" dir="rtl">
      <div className="mb-6 text-right">
        <h1 className="text-2xl font-bold">تخفیف و قیمت</h1>
        <p className="mt-1 text-sm text-[var(--secondary)]">{count} محصول · تغییرات مستقیم روی دیتابیس اعمال می‌شود</p>
        {msg && <p role="status" className="mt-2 text-sm text-emerald-700">{msg}</p>}
        {err && <p role="alert" className="mt-2 text-sm text-red-600">{err}</p>}
      </div>

      <section className="mb-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-right">
        <h2 className="font-bold mb-3">تخفیف دسته</h2>
        <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
          <label className="text-sm flex-1"><span className="text-[var(--secondary)] text-xs">دسته</span><Cats value={discCat} onChange={setDiscCat} /></label>
          <label className="text-sm w-full sm:w-24"><span className="text-[var(--secondary)] text-xs">درصد (حداکثر ۹۰)</span><input value={discPct} onChange={(e) => setDiscPct(e.target.value)} className={input} dir="ltr" inputMode="decimal" /></label>
          <button type="button" disabled={busy} onClick={() => void run(discCat, "discount", discPct, "تخفیف اعمال شد")} className="rounded-full bg-[var(--foreground)] px-5 py-2.5 text-sm text-[var(--background)] disabled:opacity-50">اعمال تخفیف</button>
          <button type="button" disabled={busy} onClick={() => void run(discCat, "clear_discount", "0", "تخفیف برداشته شد")} className="rounded-full border border-[var(--border)] px-5 py-2.5 text-sm disabled:opacity-50">حذف تخفیف</button>
        </div>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-right">
        <h2 className="font-bold mb-1">افزایش قیمت</h2>
        <p className="text-xs text-[var(--secondary)] mb-3">روی قیمت اصلی اعمال می‌شود؛ اگر تخفیف فعال باشد، نسبت تخفیف حفظ می‌شود. نتیجه همیشه به تومان کامل گرد می‌شود.</p>
        <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
          <label className="text-sm flex-1"><span className="text-[var(--secondary)] text-xs">دسته</span><Cats value={upCat} onChange={setUpCat} /></label>
          <label className="text-sm w-full sm:w-24"><span className="text-[var(--secondary)] text-xs">درصد (حداکثر ۲۰۰)</span><input value={upPct} onChange={(e) => setUpPct(e.target.value)} className={input} dir="ltr" inputMode="decimal" /></label>
          <button type="button" disabled={busy} onClick={() => void run(upCat, "increase", upPct, "افزایش اعمال شد")} className="rounded-full bg-[var(--foreground)] px-5 py-2.5 text-sm text-[var(--background)] disabled:opacity-50">اعمال افزایش</button>
        </div>
      </section>
    </div>
  );
}
