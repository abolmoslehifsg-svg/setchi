"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Category, addCategory, getAllCategories, removeCategory } from "@/lib/categories";
import { CATEGORIES_UPDATED_EVENT } from "@/lib/catalog-storage";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

const BUILTIN_SLUGS = new Set([
  "oversized-tshirt", "hoodie", "cargo-pants", "jacket", "sneakers", "accessories",
]);
type DbCategory = { id: string; slug: string; name_fa: string; sort_order: number | null };

function makeSlug(): string {
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().replace(/-/g, "")
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  return `custom-${id.slice(0, 20)}`;
}

export default function AdminCategoriesPage() {
  const [items, setItems] = useState<Category[]>([]);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const databaseMode = isSupabaseConfigured();

  const flash = useCallback((value: string) => {
    setMsg(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(""), 3000);
  }, []);

  const refresh = useCallback(async () => {
    if (!databaseMode) {
      setItems(getAllCategories());
      setLoading(false);
      return;
    }
    const client = getSupabase();
    if (!client) {
      setItems([]);
      setLoading(false);
      flash("اتصال دیتابیس در دسترس نیست.");
      return;
    }
    setLoading(true);
    const { data, error } = await client
      .from("categories")
      .select("id,slug,name_fa,sort_order")
      .order("sort_order", { ascending: true })
      .order("name_fa", { ascending: true });
    if (error) {
      setItems([]);
      flash("دریافت دسته‌بندی‌ها از دیتابیس ناموفق بود. دسترسی ادمین و RLS را بررسی کن.");
    } else {
      const rows = (Array.isArray(data) ? data : []) as DbCategory[];
      setItems(rows.map((row) => ({
        id: row.slug,
        label: row.name_fa,
        sizes: [],
        custom: !BUILTIN_SLUGS.has(row.slug),
      })));
    }
    setLoading(false);
  }, [databaseMode, flash]);

  useEffect(() => {
    void refresh();
    const onUp = () => { void refresh(); };
    window.addEventListener(CATEGORIES_UPDATED_EVENT, onUp);
    return () => {
      window.removeEventListener(CATEGORIES_UPDATED_EVENT, onUp);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [refresh]);

  const create = async () => {
    const label = name.trim().slice(0, 40);
    if (!label) return flash("نام دسته لازم است.");
    setBusy(true);
    try {
      if (!databaseMode) {
        const result = addCategory(label);
        if (result.error) flash(result.error);
        else {
          setName("");
          await refresh();
          flash(result.created ? "دسته در همین مرورگر اضافه شد؛ این حالت آزمایشی است." : "این دسته از قبل وجود دارد.");
        }
        return;
      }
      const client = getSupabase();
      if (!client) return flash("اتصال دیتابیس در دسترس نیست.");
      const duplicate = items.some((item) => item.label.trim().toLocaleLowerCase() === label.toLocaleLowerCase());
      if (duplicate) return flash("دسته‌ای با این نام وجود دارد.");
      const nextOrder = items.length + 1;
      const { error } = await client.from("categories").insert({ slug: makeSlug(), name_fa: label, sort_order: nextOrder });
      if (error) {
        flash(error.code === "42501" ? "اجازهٔ مدیریت دسته‌بندی‌ها وجود ندارد." : "ثبت دسته ناموفق بود؛ احتمالاً نام یا محدودیت دیتابیس مشکل دارد.");
        return;
      }
      setName("");
      await refresh();
      flash("دسته در دیتابیس ثبت شد.");
    } catch {
      flash("عملیات دسته‌بندی انجام نشد؛ اتصال را بررسی کن.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (slug: string, label: string) => {
    if (!confirm(`حذف «${label}»؟ اگر محصولی از این دسته استفاده کند، دیتابیس حذف را رد می‌کند.`)) return;
    setBusy(true);
    try {
      if (!databaseMode) {
        removeCategory(slug);
        await refresh();
        flash("دسته از این مرورگر حذف شد.");
        return;
      }
      const client = getSupabase();
      if (!client) return flash("اتصال دیتابیس در دسترس نیست.");
      const { error } = await client.from("categories").delete().eq("slug", slug);
      if (error) {
        flash(error.code === "23503"
          ? "این دسته به محصول متصل است و قابل حذف نیست. ابتدا محصولاتش را به دستهٔ دیگری منتقل کن."
          : error.code === "42501"
            ? "اجازهٔ حذف دسته‌بندی وجود ندارد."
            : "حذف دسته ناموفق بود.");
        return;
      }
      await refresh();
      flash("دسته از دیتابیس حذف شد.");
    } catch {
      flash("حذف دسته انجام نشد؛ اتصال را بررسی کن.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="text-right" dir="rtl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">دسته‌بندی‌ها</h1>
        <p className="mt-1 text-sm text-[var(--secondary)]">
          {databaseMode ? "دسته‌ها مستقیماً از دیتابیس خوانده و در همان‌جا مدیریت می‌شوند." : "حالت آزمایشی: دسته‌ها فقط در همین مرورگر ذخیره می‌شوند."}
        </p>
        {msg && <p role="status" className="mt-2 text-sm text-[var(--success)]">{msg}</p>}
      </div>

      <section className="mb-6 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <h2 className="mb-3 font-bold">افزودن دسته</h2>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex-1 text-sm">
            <span className="text-xs text-[var(--secondary)]">نام دسته (حداکثر ۴۰ نویسه)</span>
            <input
              value={name}
              maxLength={40}
              disabled={busy}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثلاً کت و شلوار"
              className="mt-1 w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-right text-sm"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void create(); } }}
            />
          </label>
          <button type="button" disabled={busy || !name.trim()} onClick={() => void create()} className="rounded-full bg-[var(--foreground)] px-5 py-2.5 text-sm text-[var(--background)] disabled:opacity-50">
            {busy ? "در حال انجام…" : "افزودن"}
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)]">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
          <h2 className="font-bold">لیست دسته‌ها ({items.length})</h2>
          <button type="button" disabled={loading || busy} onClick={() => void refresh()} className="text-xs underline disabled:opacity-50">به‌روزرسانی</button>
        </div>
        {loading ? <p className="p-4 text-sm text-[var(--secondary)]">در حال دریافت…</p> : items.length === 0 ? <p className="p-4 text-sm text-[var(--secondary)]">دسته‌ای پیدا نشد.</p> : (
          <ul className="divide-y divide-[var(--border)]">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div>
                  <div className="font-medium">{item.label}</div>
                  <div className="text-xs text-[var(--secondary)]" dir="ltr">{item.id}{!item.custom && " · پیش‌فرض"}</div>
                </div>
                {item.custom && <button type="button" disabled={busy} className="rounded-full border border-[var(--danger)] px-3 py-1.5 text-xs text-[var(--danger)] disabled:opacity-50" onClick={() => void remove(item.id, item.label)}>حذف</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
