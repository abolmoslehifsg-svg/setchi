"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useCustomerSession } from "@/lib/customer-auth";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { deleteAddress, loadAddresses, saveAddress, type AddressInput, type SavedAddress } from "@/lib/account-data";

const EMPTY: AddressInput = { title: "", full_name: "", phone: "", province: "", city: "", address_line: "", postal_code: "", is_default: false };

export default function AddressesPage() {
  const { user, ready } = useCustomerSession();
  const uid = user?.source === "supabase" ? user.id ?? null : null;
  const [list, setList] = useState<SavedAddress[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState<{ id?: string; v: AddressInput } | null>(null);

  const load = useCallback(async (id: string) => {
    setState("loading");
    const r = await loadAddresses(id);
    if (r.ok) { setList(r.value); setState("ready"); } else { setMsg({ ok: false, text: r.error }); setState("error"); }
  }, []);
  useEffect(() => { if (uid) void load(uid); else { setList([]); setState("idle"); } }, [uid, load]);

  const submit = async () => {
    if (!uid || !form) return;
    const v = form.v;
    const clean: AddressInput = { ...v, title: v.title || null, province: v.province || null, postal_code: v.postal_code || null };
    const r = await saveAddress(uid, clean, form.id);
    if (!r.ok) return setMsg({ ok: false, text: `ذخیره نشد: ${r.error}` });
    setMsg({ ok: true, text: "آدرس در حساب ذخیره شد." });
    setForm(null);
    await load(uid);
  };
  const remove = async (id: string) => {
    if (!uid || !confirm("این آدرس حذف شود؟")) return;
    const r = await deleteAddress(uid, id);
    if (!r.ok) return setMsg({ ok: false, text: `حذف نشد: ${r.error}` });
    setMsg({ ok: true, text: "آدرس حذف شد." });
    await load(uid);
  };
  const field = (k: keyof AddressInput, label: string, dir?: "ltr") => form && (
    <label className="block text-xs">{label}
      <input dir={dir} value={String(form.v[k] ?? "")} onChange={(e) => setForm({ ...form, v: { ...form.v, [k]: e.target.value } })} className="mt-1 w-full rounded-xl border border-[var(--border)] bg-transparent p-2 text-sm" />
    </label>
  );

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10" dir="rtl">
      <h1 className="text-2xl font-bold">آدرس‌های من</h1>
      {!isSupabaseConfigured() && <p role="status" className="mt-4 text-sm text-[var(--secondary)]">ذخیرهٔ آدرس فقط با حساب کاربری واقعی در دسترس است.</p>}
      {isSupabaseConfigured() && ready && !uid && <p role="status" className="mt-4 text-sm">برای مدیریت آدرس‌ها <Link href="/auth/login/" className="underline">وارد شو</Link>.</p>}
      {msg && <p role={msg.ok ? "status" : "alert"} className="mt-4 text-sm">{msg.text}</p>}
      {state === "loading" && <p role="status" className="mt-4 text-sm">در حال بارگذاری…</p>}
      {state === "ready" && (
        <>
          {list.length === 0 && <p className="mt-4 text-sm text-[var(--secondary)]">آدرسی ذخیره نشده است.</p>}
          <ul className="mt-4 space-y-3">
            {list.map((a) => (
              <li key={a.id} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">
                <p className="font-semibold">{a.title || a.full_name}{a.is_default ? " · پیش‌فرض" : ""}</p>
                <p className="text-xs text-[var(--secondary)]">{a.full_name} · {a.phone} · {a.city} · {a.address_line}</p>
                <div className="mt-2 flex gap-3 text-xs">
                  <button type="button" className="underline" onClick={() => setForm({ id: a.id, v: { title: a.title, full_name: a.full_name, phone: a.phone, province: a.province, city: a.city, address_line: a.address_line, postal_code: a.postal_code, is_default: a.is_default } })}>ویرایش</button>
                  <button type="button" className="underline" onClick={() => void remove(a.id)}>حذف</button>
                </div>
              </li>
            ))}
          </ul>
          {!form && <button type="button" className="mt-4 rounded-full border border-[var(--border)] px-4 py-2 text-sm" onClick={() => setForm({ v: { ...EMPTY, is_default: list.length === 0 } })}>افزودن آدرس</button>}
        </>
      )}
      {form && (
        <div className="mt-4 space-y-2 rounded-2xl border border-[var(--border)] p-4">
          {field("title", "عنوان (اختیاری)")}{field("full_name", "نام گیرنده")}{field("phone", "موبایل (09…)", "ltr")}
          {field("province", "استان")}{field("city", "شهر")}{field("address_line", "نشانی کامل")}{field("postal_code", "کد پستی", "ltr")}
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.v.is_default} onChange={(e) => setForm({ ...form, v: { ...form.v, is_default: e.target.checked } })} />آدرس پیش‌فرض</label>
          <div className="flex gap-3 text-sm">
            <button type="button" className="rounded-full border border-[var(--border)] px-4 py-1" onClick={() => void submit()}>ذخیره</button>
            <button type="button" className="underline" onClick={() => setForm(null)}>انصراف</button>
          </div>
        </div>
      )}
    </div>
  );
}
