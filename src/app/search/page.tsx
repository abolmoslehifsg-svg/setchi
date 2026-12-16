"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "@/components/SafeImage";
import { formatPrice, getAllProducts, productHref, unavailableLabel, type LiveProduct } from "@/data/products";
import { getAllCategories } from "@/lib/categories";
import { searchStorefront, type SearchRpcClient } from "@/lib/marketplace/search-client";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  hasSearchCriteria, parseTomanInput, sanitizeQuery, searchLocalProducts, SEARCH_PAGE_SIZE, type SearchFilters,
} from "@/lib/search";

const DEBOUNCE_MS = 350;
const SIZES = ["XS", "S", "M", "L", "XL", "XXL"];

type CatOption = { slug: string; label: string };

function readUrl(): { q: string; category: string; size: string; color: string; min: string; max: string } {
  const p = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
  return { q: sanitizeQuery(p.get("q")), category: p.get("cat") ?? "", size: p.get("size") ?? "", color: sanitizeQuery(p.get("color")), min: p.get("min") ?? "", max: p.get("max") ?? "" };
}

export default function SearchPage() {
  const dbMode = isSupabaseConfigured();
  const inputRef = useRef<HTMLInputElement>(null);

  const [text, setText] = useState("");
  const [category, setCategory] = useState("");
  const [size, setSize] = useState("");
  const [color, setColor] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [cats, setCats] = useState<CatOption[]>([]);

  const [results, setResults] = useState<LiveProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const seq = useRef(0);

  // initial state from the URL (shareable links), once
  useEffect(() => {
    const u = readUrl();
    setText(u.q); setCategory(u.category); setSize(u.size); setColor(u.color); setMin(u.min); setMax(u.max);
    if (u.category || u.size || u.color || u.min || u.max) setFiltersOpen(true);
    inputRef.current?.focus();
  }, []);

  // categories for the filter
  useEffect(() => {
    if (!dbMode) {
      setCats(getAllCategories().map((c) => ({ slug: c.id, label: c.label })));
      return;
    }
    const sb = getSupabase();
    if (!sb) return;
    void Promise.resolve(sb.from("categories").select("slug,name_fa").order("sort_order")).then(({ data }) => {
      if (Array.isArray(data)) setCats(data.map((c: { slug: string; name_fa: string }) => ({ slug: c.slug, label: c.name_fa })));
    }).catch(() => {});
  }, [dbMode]);

  const filters = useMemo<SearchFilters>(() => ({
    q: sanitizeQuery(text),
    category: category || undefined,
    size: size || undefined,
    color: sanitizeQuery(color) || undefined,
    minPrice: parseTomanInput(min),
    maxPrice: parseTomanInput(max),
  }), [text, category, size, color, min, max]);
  const filterKey = JSON.stringify(filters);

  const run = useCallback(async (f: SearchFilters, offset: number) => {
    const mine = ++seq.current;
    if (offset === 0) setLoading(true); else setLoadingMore(true);
    setError(null);
    if (!dbMode) {
      // demo mode: filter the local catalog in memory (no network)
      const all = searchLocalProducts(getAllProducts(false), f);
      if (mine !== seq.current) return;
      setResults(all.slice(0, offset + SEARCH_PAGE_SIZE)); setTotal(all.length);
    } else {
      const sb = getSupabase() as unknown as SearchRpcClient | null;
      if (!sb) { setError("اتصال به سرور پیکربندی نشده است."); setLoading(false); setLoadingMore(false); return; }
      const r = await searchStorefront(sb, f, offset);
      if (mine !== seq.current) return; // a newer search started: drop this answer
      if (!r.ok) setError(r.message);
      else { setResults((prev) => (offset === 0 ? r.products : [...prev, ...r.products])); setTotal(r.total); }
    }
    setSearched(true); setLoading(false); setLoadingMore(false);
  }, [dbMode]);

  // debounced search + URL sync (replaceState: no navigation, no extra history entries)
  useEffect(() => {
    const f = JSON.parse(filterKey) as SearchFilters;
    const params = new URLSearchParams();
    if (f.q) params.set("q", f.q);
    if (category) params.set("cat", category);
    if (size) params.set("size", size);
    if (f.color) params.set("color", f.color);
    if (min) params.set("min", min);
    if (max) params.set("max", max);
    const qs = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    if (!hasSearchCriteria(f)) {
      seq.current++; setResults([]); setTotal(0); setSearched(false); setLoading(false); setError(null);
      return;
    }
    setLoading(true);
    const t = setTimeout(() => void run(f, 0), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [filterKey, category, size, min, max, run]);

  const clearAll = () => { setText(""); setCategory(""); setSize(""); setColor(""); setMin(""); setMax(""); inputRef.current?.focus(); };
  const hasFilters = Boolean(category || size || color || min || max);
  const tooShort = sanitizeQuery(text).length === 1 && !hasFilters;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8" dir="rtl">
      <h1 className="mb-4 text-2xl font-bold">جست‌وجو</h1>

      <form role="search" onSubmit={(e) => { e.preventDefault(); void run(filters, 0); }} className="mb-3">
        <label htmlFor="site-search" className="sr-only">جست‌وجوی محصولات</label>
        <div className="relative">
          <input
            id="site-search"
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            maxLength={80}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") setText(""); }}
            placeholder="نام محصول، برند، دسته یا توضیحات…"
            className="w-full rounded-full border border-[var(--border)] bg-[var(--card)] py-3 pe-12 ps-5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)] [&::-webkit-search-cancel-button]:hidden"
          />
          {text && (
            <button type="button" onClick={() => { setText(""); inputRef.current?.focus(); }} aria-label="پاک کردن جست‌وجو"
              className="absolute inset-y-0 end-0 flex w-11 items-center justify-center text-lg text-[var(--secondary)] hover:text-[var(--foreground)]">×</button>
          )}
        </div>
      </form>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen} aria-controls="search-filters" className="rounded-full bg-[var(--muted)] px-4 py-1.5 text-sm">
          فیلترها{hasFilters ? " •" : ""}
        </button>
        {(hasFilters || text) && <button type="button" onClick={clearAll} className="text-xs text-link">پاک کردن همه</button>}
      </div>

      {filtersOpen && (
        <div id="search-filters" className="mb-6 grid grid-cols-2 gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 sm:grid-cols-3 lg:grid-cols-5">
          <label className="text-xs text-[var(--secondary)]">دسته
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm text-[var(--foreground)]">
              <option value="">همه</option>
              {cats.map((c) => <option key={c.slug} value={c.slug}>{c.label}</option>)}
            </select>
          </label>
          <label className="text-xs text-[var(--secondary)]">سایز
            <select value={size} onChange={(e) => setSize(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm text-[var(--foreground)]">
              <option value="">همه</option>
              {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="text-xs text-[var(--secondary)]">رنگ
            <input value={color} maxLength={30} onChange={(e) => setColor(e.target.value)} placeholder="مثلاً Black" dir="ltr" className="mt-1 w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm text-[var(--foreground)]" />
          </label>
          <label className="text-xs text-[var(--secondary)]">حداقل قیمت (تومان)
            <input value={min} inputMode="numeric" maxLength={14} onChange={(e) => setMin(e.target.value)} dir="ltr" className="mt-1 w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm text-[var(--foreground)]" />
          </label>
          <label className="text-xs text-[var(--secondary)]">حداکثر قیمت (تومان)
            <input value={max} inputMode="numeric" maxLength={14} onChange={(e) => setMax(e.target.value)} dir="ltr" className="mt-1 w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm text-[var(--foreground)]" />
          </label>
        </div>
      )}

      <p className="mb-4 text-sm text-[var(--secondary)]" aria-live="polite">
        {loading ? "" : searched && !error ? `${total} نتیجه` : ""}
      </p>

      {tooShort ? (
        <p className="py-12 text-center text-[var(--secondary)]">حداقل ۲ حرف بنویس یا یک فیلتر انتخاب کن.</p>
      ) : !hasSearchCriteria(filters) ? (
        <p className="py-12 text-center text-[var(--secondary)]">نام محصول، برند یا دسته را جست‌وجو کن.</p>
      ) : loading ? (
        <p className="py-12 text-center text-[var(--secondary)]" role="status">در حال جست‌وجو…</p>
      ) : error ? (
        <div className="rounded-2xl border border-dashed border-red-300 p-10 text-center" role="alert">
          <p className="mb-4 text-red-600">{error}</p>
          <button type="button" onClick={() => void run(filters, 0)} className="btn btn-outline px-5 py-2 text-sm">تلاش دوباره</button>
        </div>
      ) : searched && results.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border)] p-10 text-center">
          <p className="mb-4 text-[var(--secondary)]">نتیجه‌ای پیدا نشد. عبارت دیگری امتحان کن یا فیلترها را کم کن.</p>
          <button type="button" onClick={clearAll} className="btn btn-outline px-5 py-2 text-sm">پاک کردن جست‌وجو</button>
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4">
            {results.map((p) => (
              <li key={p.id}>
                <Link href={productHref(p.id)} className="block overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] card-interactive">
                  <div className="relative aspect-[3/4] bg-[var(--muted)]">
                    <Image src={p.images[0]} alt={p.nameFa} fill className="object-cover" sizes="(max-width: 640px) 50vw, 25vw" />
                  </div>
                  <div className="p-3">
                    {p.brandFa && <p className="text-[11px] text-[var(--secondary)]">{p.brandFa}</p>}
                    <h2 className="line-clamp-2 text-sm font-semibold">{p.nameFa}</h2>
                    <p className="mt-1 text-sm font-medium">
                      {p.variants && new Set(p.variants.map((v) => v.price)).size > 1 ? "از " : ""}
                      {formatPrice(p.price)}
                    </p>
                    {unavailableLabel(p) ? <p className="mt-1 text-xs text-red-600">{unavailableLabel(p)}</p> : <p className="mt-1 text-xs text-[var(--success)]">موجود</p>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {results.length < total && (
            <div className="mt-8 text-center">
              <button type="button" disabled={loadingMore} onClick={() => void run(filters, results.length)} className="btn btn-outline px-6 py-2 text-sm disabled:opacity-60">
                {loadingMore ? "…" : "نمایش بیشتر"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
