"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Image from "@/components/SafeImage";
import { useSeller } from "@/components/seller/SellerGate";
import { ProductStatusBadge } from "@/components/seller/StatusBadge";
import { deactivateProduct, listProducts, type ProductPage } from "@/lib/seller/client";
import { dateFa, irrLabel, num } from "@/lib/seller/format";
import { PRODUCT_STATUS_LABEL } from "@/lib/seller/model";

const PAGE = 20;
const SORTS: [string, string][] = [["updated_desc", "جدیدترین ویرایش"], ["updated_asc", "قدیمی‌ترین ویرایش"], ["title", "نام"], ["price_asc", "ارزان‌ترین"], ["price_desc", "گران‌ترین"], ["stock_asc", "موجودی کمتر"], ["stock_desc", "موجودی بیشتر"]];

function Products() {
  const { client } = useSeller();
  const params = useSearchParams();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [sort, setSort] = useState("updated_desc");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<ProductPage | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => { const t = setTimeout(() => { setQ(search); setPage(0); }, 300); return () => clearTimeout(t); }, [search]);

  const load = useCallback(async () => {
    setErr("");
    const r = await listProducts(client, { search: q, status, sort, limit: PAGE, offset: page * PAGE });
    if (r.ok) setData(r.data); else setErr(r.message);
  }, [client, q, status, sort, page]);
  useEffect(() => { void load(); }, [load]);

  const off = async (id: string, title: string) => {
    if (!confirm(`«${title}» غیرفعال شود؟ از فروشگاه برداشته می‌شود و برای فعال‌سازی دوباره باید به بازبینی برود.`)) return;
    setBusy(id);
    const r = await deactivateProduct(client, id);
    setBusy("");
    if (!r.ok) setErr(r.message); else void load();
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">محصولات من</h1>
        <Link href="/seller/products/edit/" className="btn btn-cta px-5 py-2.5 text-sm">+ محصول جدید</Link>
      </div>
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <label className="text-xs">جست‌وجو<input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="نام محصول" className="mt-1 h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm" /></label>
        <label className="text-xs">وضعیت
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} className="mt-1 h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm">
            <option value="">همه</option>
            {Object.entries(PRODUCT_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="text-xs">مرتب‌سازی
          <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(0); }} className="mt-1 h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm">
            {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
      </div>
      {err && <p role="alert" className="mb-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{err}</p>}
      {!data && !err && <p role="status" className="text-[var(--secondary)]">در حال بارگذاری…</p>}
      {data && data.rows.length === 0 && (
        <div className="rounded-2xl border border-dashed border-[var(--border)] p-10 text-center" role="status">
          <p className="font-semibold">{q || status ? "محصولی با این فیلتر پیدا نشد." : "هنوز محصولی ثبت نکرده‌ای."}</p>
          {!q && !status && <Link href="/seller/products/edit/" className="btn btn-primary mt-4 inline-flex px-6 py-2.5 text-sm">اولین محصول را بساز</Link>}
        </div>
      )}
      {data && data.rows.length > 0 && (
        <ul className="space-y-3">
          {data.rows.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3">
              <span className="relative h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-[var(--muted)]">{p.image_url && <Image src={p.image_url} alt="" fill className="object-cover" sizes="64px" />}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{p.title_fa}</p>
                <p className="text-xs text-[var(--secondary)]">{p.category_fa ?? "بدون دسته"} · ویرایش {dateFa(p.updated_at)}</p>
                <p className="mt-1 text-sm">{p.min_price ? `از ${irrLabel(p.min_price)}` : "بدون قیمت"} · موجودی {num(p.stock)}</p>
                {p.status === "rejected" && p.review_note && <p className="mt-1 rounded-lg bg-[var(--muted)] p-2 text-xs">دلیل رد: {p.review_note}</p>}
              </div>
              <div className="flex flex-col items-end gap-2">
                <ProductStatusBadge status={p.status} />
                <div className="flex gap-1">
                  <Link href={`/seller/products/edit/?id=${p.id}`} className="btn btn-ghost min-h-11 px-4 text-xs">ویرایش</Link>
                  {p.status !== "inactive" && <button type="button" disabled={busy === p.id} onClick={() => off(p.id, p.title_fa)} className="btn btn-ghost min-h-11 px-4 text-xs disabled:opacity-50">غیرفعال‌سازی</button>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && data.total > PAGE && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm">
          <button type="button" disabled={page === 0} onClick={() => setPage((x) => x - 1)} className="btn btn-ghost min-h-11 px-4 disabled:opacity-40">قبلی</button>
          <span>{num(page + 1)} / {num(pages)} ({num(data.total)} محصول)</span>
          <button type="button" disabled={page + 1 >= pages} onClick={() => setPage((x) => x + 1)} className="btn btn-ghost min-h-11 px-4 disabled:opacity-40">بعدی</button>
        </div>
      )}
    </div>
  );
}
export default function Page() { return <Suspense fallback={null}><Products /></Suspense>; }
