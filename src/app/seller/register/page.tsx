"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { registerSeller } from "@/lib/marketplace/sellers";

const input = "mt-1 h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm";

export default function Page() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [shop, setShop] = useState("");
  const [slug, setSlug] = useState("");
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) { setSignedIn(false); return; }
    void sb.auth.getUser().then(({ data }) => setSignedIn(!!data.user)).catch(() => setSignedIn(false));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (shop.trim().length < 2) { setErr("نام فروشگاه را وارد کن."); return; }
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) { setErr("آدرس فروشگاه فقط حروف کوچک انگلیسی، عدد و خط تیره (۳ تا ۴۰ نویسه) باشد."); return; }
    setBusy(true);
    try {
      await registerSeller({ shopName: shop.trim(), slug, city, phone, description });
      setDone(true);
    } catch (x) {
      setErr(x instanceof Error ? x.message : "ثبت انجام نشد.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div dir="rtl" className="mx-auto max-w-lg py-8">
      <h1 className="mb-2 text-2xl font-bold">ثبت‌نام فروشنده</h1>
      {!isSupabaseConfigured() && <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">اتصال به سرور پیکربندی نشده است.</p>}
      {isSupabaseConfigured() && signedIn === false && (
        <p className="text-sm">ابتدا <Link href="/auth/login/?next=/seller/register/" className="text-link">وارد حساب شو</Link> یا <Link href="/auth/register/" className="text-link">حساب بساز</Link>.</p>
      )}
      {done && <p role="status" className="rounded-xl border border-green-300 bg-green-50 p-4 text-sm text-green-900">درخواست ثبت شد. پس از تأیید مدیر می‌توانی وارد <Link href="/seller/dashboard/" className="text-link">پنل فروشنده</Link> شوی.</p>}
      {signedIn && !done && (
        <form onSubmit={submit} className="mt-4 space-y-4">
          <p className="text-xs text-[var(--secondary)]">فروشگاه تو پس از بررسی مدیر فعال می‌شود. محصولات هم قبل از انتشار بازبینی می‌شوند.</p>
          {err && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{err}</p>}
          <label className="block text-sm">نام فروشگاه<input className={input} value={shop} onChange={(e) => setShop(e.target.value)} maxLength={80} /></label>
          <label className="block text-sm">آدرس فروشگاه (انگلیسی)<input dir="ltr" className={input} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder="my-shop" /></label>
          <label className="block text-sm">شهر<input className={input} value={city} onChange={(e) => setCity(e.target.value)} /></label>
          <label className="block text-sm">تلفن<input dir="ltr" inputMode="tel" className={input} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
          <label className="block text-sm">توضیحات<textarea className={`${input} h-24 py-2`} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} /></label>
          <button type="submit" disabled={busy} className="btn btn-primary min-h-11 px-6 text-sm disabled:opacity-50">{busy ? "در حال ثبت…" : "ثبت درخواست"}</button>
        </form>
      )}
    </div>
  );
}
