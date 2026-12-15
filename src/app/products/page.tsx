"use client";

import { inBudgetBand } from "@/lib/budget";
import { useEffect, useMemo, useState } from "react";
import Image from "@/components/SafeImage";
import Link from "next/link";
import { formatPrice, productHref, unavailableLabel } from "@/data/products";
import { Category, getAllCategories } from "@/lib/categories";
import { useLiveCatalog } from "@/lib/use-live-catalog";
import { ProductCategory } from "@/types";
import { useFavorites } from "@/context/FavoritesContext";
import { HeartButton } from "@/components/HeartButton";

type SortKey = "default" | "price-asc" | "price-desc" | "name";

export default function ProductsPage() {
  const [category, setCategory] = useState<ProductCategory | "all">("all");
  const [q, setQ] = useState("");
  const [color, setColor] = useState("all");
  const [sort, setSort] = useState<SortKey>("default");
  const [priceBand, setPriceBand] = useState<"all" | "budget" | "mid" | "premium">("all");
  const [cats, setCats] = useState<Category[]>([]);
  const { products: list, ready, error, source, reload } = useLiveCatalog();
  const { isProductFavorite, toggleProductFavorite } = useFavorites();

  useEffect(() => { if (source === "local") setCats(getAllCategories()); }, [source]);
  // database mode: category chips come from the products that really exist (no local/custom categories mixed in)
  const dbCats = useMemo<Category[]>(() => {
    if (source !== "db") return [];
    const seen = new Map<string, string>();
    list.forEach((p) => { if (!seen.has(p.category)) seen.set(p.category, p.categoryFa || p.category); });
    return [...seen].map(([id, label]) => ({ id, label }) as Category);
  }, [list, source]);

  const colorOptions = useMemo(() => {
    const set = new Set<string>();
    list.forEach((p) => p.colors?.forEach((c) => set.add(c)));
    return ["all", ...Array.from(set).sort()];
  }, [list]);

  const filtered = useMemo(() => {
    let out = list;
    if (category !== "all") out = out.filter((p) => p.category === category);
    const query = q.trim().toLowerCase();
    if (query) {
      out = out.filter(
        (p) =>
          p.nameFa?.toLowerCase().includes(query) ||
          p.name?.toLowerCase().includes(query) ||
          p.tags?.some((t) => t.toLowerCase().includes(query))
      );
    }
    if (color !== "all") out = out.filter((p) => p.colors?.some((c) => c.toLowerCase().includes(color.toLowerCase())));
    if (priceBand !== "all") {
      out = out.filter((p) => inBudgetBand(p.price, priceBand));
    }
    const sorted = [...out];
    if (sort === "price-asc") sorted.sort((a, b) => a.price - b.price);
    else if (sort === "price-desc") sorted.sort((a, b) => b.price - a.price);
    else if (sort === "name") sorted.sort((a, b) => (a.nameFa || "").localeCompare(b.nameFa || "", "fa"));
    return sorted;
  }, [list, category, q, color, priceBand, sort]);

  const filters: { id: ProductCategory | "all"; label: string }[] = [
    { id: "all", label: "همه" },
    ...(source === "db" ? dbCats : cats).map((c) => ({ id: c.id, label: c.label })),
  ];

  const clearExtra = () => {
    setCategory("all");
    setQ("");
    setColor("all");
    setPriceBand("all");
    setSort("default");
  };

  const hasFilters = category !== "all" || !!q || color !== "all" || priceBand !== "all" || sort !== "default";

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 lg:py-16" dir="rtl">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">کاتالوگ محصولات</h1>
          <p className="mt-2 text-[var(--secondary)]">جستجو، فیلتر و مرتب‌سازی</p>
        </div>
        <Link href="/favorites/" className="text-sm text-link">علاقه‌مندی‌ها →</Link>
      </div>

      <div className="mb-4">
        <label htmlFor="product-search" className="sr-only">جستجوی محصول</label>
        <input id="product-search" type="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="جستجو: نام یا برچسب…"
          className="field w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm" />
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-3 mb-3">
        {filters.map((cat) => (
          <button key={cat.id} type="button" onClick={() => setCategory(cat.id)} aria-pressed={category === cat.id}
            className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium ${
              category === cat.id ? "bg-[var(--foreground)] text-[var(--background)]" : "bg-[var(--muted)]"
            }`}>{cat.label}</button>
        ))}
      </div>

      <div className="mb-6 flex flex-wrap gap-2 items-center">
        <label className="text-xs text-[var(--secondary)]">رنگ
          <select className="mr-2 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-sm" value={color} onChange={(e) => setColor(e.target.value)}>
            {colorOptions.map((c) => <option key={c} value={c}>{c === "all" ? "همه رنگ‌ها" : c}</option>)}
          </select>
        </label>
        <label className="text-xs text-[var(--secondary)]">بودجه
          <select className="mr-2 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-sm" value={priceBand} onChange={(e) => setPriceBand(e.target.value as typeof priceBand)}>
            <option value="all">همه قیمت‌ها</option>
            <option value="budget">کمتر از ۵ م</option>
            <option value="mid">۵ تا ۸ م</option>
            <option value="premium">۸ م به بالا</option>
          </select>
        </label>
        <label className="text-xs text-[var(--secondary)]">مرتب‌سازی
          <select className="mr-2 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-sm" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="default">پیش‌فرض</option>
            <option value="price-asc">ارزان‌ترین</option>
            <option value="price-desc">گران‌ترین</option>
            <option value="name">نام</option>
          </select>
        </label>
        {hasFilters && <button type="button" onClick={clearExtra} className="text-xs text-link">پاک کردن فیلترها</button>}
      </div>

      <p className="mb-6 text-sm text-[var(--secondary)]" aria-live="polite">{ready && !error ? `${filtered.length} محصول` : ""}</p>

      {!ready ? (
        <p className="py-16 text-center text-[var(--secondary)]" role="status">در حال بارگذاری محصولات…</p>
      ) : error ? (
        <div className="rounded-2xl border border-dashed border-red-300 p-12 text-center" role="alert">
          <p className="mb-4 text-red-600">{error}</p>
          <button type="button" onClick={reload} className="btn btn-outline px-5 py-2 text-sm">تلاش دوباره</button>
        </div>
      ) : source === "db" && list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border)] p-12 text-center">
          <p className="text-[var(--secondary)]">هنوز محصولی منتشر نشده است.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border)] p-12 text-center">
          <p className="text-[var(--secondary)] mb-4">چیزی پیدا نشد.</p>
          <button type="button" onClick={clearExtra} className="btn btn-outline px-5 py-2 text-sm">حذف فیلترها</button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {filtered.map((p) => (
            <div key={p.id} className="group relative">
              <div className="absolute top-2 left-2 z-10">
                <HeartButton active={isProductFavorite(p.id)} onToggle={() => toggleProductFavorite(p.id)} size="sm" />
              </div>
              <Link href={productHref(p.id)} className="block overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] card-interactive">
                <div className="relative aspect-[3/4] bg-[var(--muted)]">
                  <Image src={p.images[0]} alt={p.nameFa} fill className="object-cover outfit-image" sizes="(max-width: 640px) 50vw, 25vw" />
                </div>
                <div className="p-3">
                  <h2 className="text-sm font-semibold line-clamp-2">{p.nameFa}</h2>
                  <p className="mt-1 text-sm font-medium">
                    {p.source === "db" && p.variants && new Set(p.variants.map((v) => v.price)).size > 1 ? "از " : ""}
                    {formatPrice(p.price)}
                  </p>
                  {unavailableLabel(p) && <p className="mt-1 text-xs text-red-600">{unavailableLabel(p)}</p>}
                </div>
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
