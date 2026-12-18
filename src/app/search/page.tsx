"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "@/components/SafeImage";
import { formatPrice, getAllProducts, productHref, unavailableLabel, type LiveProduct } from "@/data/products";
import { getAllCategories } from "@/lib/categories";
import { searchStorefront, type SearchRpcClient } from "@/lib/marketplace/search-client";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  hasSearchCriteria, nextSearchOffset, parseTomanInput, sanitizeQuery, searchLocalProducts, SEARCH_PAGE_SIZE, type SearchFilters,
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

  /** Filters the DISPLAYED results belong to: "load more" and "retry" always use these, never the (possibly newer) form state. */
  const shown = useRef<SearchFilters | null>(null);
  /** Key of the last request that was issued for offset 0 (dedupe: submit + debounce must not fire the same request twice). */
  const issued = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);

  /**
   * Request-generation control: every call takes a new generation number; an answer whose generation is no longer the
   * latest is dropped, so results always correspond to the newest filters (also across pagination vs filter changes).
   */
  const run = useCallback(async (f: SearchFilters, offset: number) => {
    const mine = ++seq.current;
    if (offset === 0) { setLoading(true); setMoreError(null); } else { setLoadingMore(true); setMoreError(null); }
    setError(null);
    let outcome: { products: LiveProduct[]; total: number } | { error: string };
    if (!dbMode) {
      // demo mode: filter the local catalog in memory (no network)
      const all = searchLocalProducts(getAllProducts(false), f);
      outcome = { products: all.slice(0, offset + SEARCH_PAGE_SIZE), total: all.length };
    } else {
      const sb = getSupabase() as unknown as SearchRpcClient | null;
      if (!sb) outcome = { error: "اتصال به سرور پیکربندی نشده است." };
      else {
        const r = await searchStorefront(sb, f, offset);
        outcome = r.ok ? { products: r.products, total: r.total } : { error: r.message };
      }
    }
    if (mine !== seq.current) return; // a newer search started: drop this answer
    if ("error" in outcome) {
      if (offset === 0) { setError(outcome.error); issued.current = null; } // allow the same search to be retried
      else setMoreError(outcome.error); // keep the results already shown
    } else {
      shown.current = f;
      if (!dbMode) { setResults(outcome.products); }
      else setResults((prev) => (offset === 0 ? outcome.products : [...prev, ...outcome.products]));
      setTotal(outcome.total);
    }
    setSearched(true); setLoading(false); setLoadingMore(false);
  }, [dbMode]);

  const cancelPending = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } };
  useEffect(() => () => { cancelPending(); seq.current++; }, []);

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
    cancelPending();
    if (!hasSearchCriteria(f)) {
      seq.current++; issued.current = null; shown.current = null;
      setResults([]); setTotal(0); setSearched(false); setLoading(false); setLoadingMore(false); setError(null); setMoreError(null);
      return;
    }
    if (issued.current === filterKey) return; // this exact search was already started (e.g. by pressing Enter)
    setLoading(true);
    timer.current = setTimeout(() => { timer.current = null; issued.current = filterKey; void run(f, 0); }, DEBOUNCE_MS);
    return cancelPending;
  }, [filterKey, category, size, min, max, run]);

  /** Enter / retry: runs NOW, cancels the pending debounce, and never repeats a search that is already in flight or shown. */
  const searchNow = (force = false) => {
    cancelPending();
    if (!hasSearchCriteria(filters)) return;
    if (!force && issued.current === filterKey) return;
    issued.current = filterKey;
    void run(filters, 0);
  };
  const loadMore = () => {
    const f = shown.current;
    const off = nextSearchOffset(results.length, total);
    if (!f || off === null || loadingMore) return;
    void run(f, off);
  };

  const clearAll = () => { setText(""); setCategory(""); setSize(""); setColor(""); setMin(""); setMax(""); inputRef.current?.focus(); };
  const hasFilters = Boolean(category || size || color || min || max);
  const tooShort = sanitizeQuery(text).length === 1 && !hasFilters;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8" dir="rtl">
      <h1 className="mb-4 text-2xl font-bold">جست‌وجو</h1>

      <form role="search" onSubmit={(e) => { e.preventDefault(); searchNow(); }} className="mb-3">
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
          <button type="button" onClick={() => searchNow(true)} className="btn btn-outline px-5 py-2 text-sm">تلاش دوباره</button>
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
          {moreError && <p className="mt-6 text-center text-sm text-red-600" role="alert">{moreError}</p>}
          {nextSearchOffset(results.length, total) !== null && (
            <div className="mt-8 text-center">
              <button type="button" disabled={loadingMore} onClick={loadMore} className="btn btn-outline px-6 py-2 text-sm disabled:opacity-60">
                {loadingMore ? "…" : moreError ? "تلاش دوباره" : "نمایش بیشتر"}
              </button>
            </div>
          )}
          {results.length < total && nextSearchOffset(results.length, total) === null && (
            <p className="mt-8 text-center text-xs text-[var(--secondary)]">برای دیدن نتایج دقیق‌تر، عبارت یا فیلترها را محدودتر کن.</p>
          )}
        </>
      )}
    </div>
  );
}
