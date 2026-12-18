"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatPrice } from "@/data/products";
import { parseProductCsv } from "@/lib/admin-csv";
import {
  IMAGE_TYPES, LIMITS, STATUS_LABEL, publishIssues, type AdminProduct, type ImageInput, type UiStatus,
} from "@/lib/admin-products-model";
import { CATALOG_UPDATED_EVENT } from "@/lib/catalog-storage";
import { compressImage } from "@/lib/image";
import {
  deleteAdminProduct, generateProductId, importProductRows, listAdminProducts, listCategories, listSellers, saveAdminProduct, setAdminProductStatus,
  type AdminClient, type CategoryOption, type ImportReport, type SellerOption,
} from "@/lib/marketplace/admin-products-client";
import { NO_COLOR, NO_SIZE } from "@/lib/variants";
import { parseIntLoose } from "@/lib/numbers";
import { LETTER_SIZES, formatSizes, parseSizes } from "@/lib/sizes";
import { parseList } from "@/lib/text-list";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

type Row = { id?: string; size: string; color: string; price: string; compareAt: string; quantity: string; active: boolean; reserved: number };
type FormImage = { key: string; input: ImageInput; preview: string };
type Form = { id?: string; sellerId: string; categorySlug: string; titleFa: string; descriptionFa: string; status: UiStatus; rows: Row[]; images: FormImage[] };

const blankRow = (): Row => ({ size: "", color: "", price: "", compareAt: "", quantity: "0", active: true, reserved: 0 });
const emptyForm = (sellerId = ""): Form => ({ sellerId, categorySlug: "", titleFa: "", descriptionFa: "", status: "draft", rows: [blankRow()], images: [] });
const client = () => getSupabase() as unknown as AdminClient | null;

function fromProduct(p: AdminProduct): Form {
  return {
    id: p.id, sellerId: p.sellerId, categorySlug: p.categorySlug ?? "", titleFa: p.titleFa, descriptionFa: p.descriptionFa, status: p.status,
    rows: p.variants.map((v) => ({ id: v.id, size: v.size, color: v.color, price: String(v.priceToman), compareAt: v.compareAtToman == null ? "" : String(v.compareAtToman), quantity: String(v.quantity), active: v.active, reserved: v.reserved })),
    images: p.images.map((i, n) => ({ key: `e${n}-${i.url}`, input: { kind: "existing", url: i.url, storagePath: i.storagePath }, preview: i.url })),
  };
}

const stockOf = (p: AdminProduct) => p.variants.filter((v) => v.active).reduce((a, v) => a + Math.max(0, v.quantity - v.reserved), 0);
const priceRange = (p: AdminProduct) => {
  const prices = p.variants.filter((v) => v.active).map((v) => v.priceToman);
  if (!prices.length) return "—";
  const lo = Math.min(...prices), hi = Math.max(...prices);
  return lo === hi ? formatPrice(lo) : `${formatPrice(lo)} – ${formatPrice(hi)}`;
};

const field = "w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm bg-white text-right";

export default function AdminProductsPage() {
  const configured = isSupabaseConfigured();
  const [items, setItems] = useState<AdminProduct[]>([]);
  const [sellers, setSellers] = useState<SellerOption[]>([]);
  const [cats, setCats] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(configured);
  const [loadError, setLoadError] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Form>(emptyForm());
  const [genSizes, setGenSizes] = useState(formatSizes(LETTER_SIZES));
  const [genColors, setGenColors] = useState("");
  const [genPrice, setGenPrice] = useState("");
  const [genStock, setGenStock] = useState("10");
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<UiStatus | "all">("all");
  const [csvReport, setCsvReport] = useState<ImportReport | null>(null);
  /**
   * Id of a NEW product, created before the first save request and kept across retries. If the RPC committed but the response
   * was lost, the retry sends the same id and the database updates that row instead of inserting a duplicate.
   * Cleared only after confirmed success, cancel/reset, or when another product is opened for editing.
   */
  const pendingNewId = useRef<string | null>(null);

  const reload = useCallback(async () => {
    const c = client();
    setLoading(true);
    const [p, s, k] = await Promise.all([listAdminProducts(c), listSellers(c), listCategories(c)]);
    setLoading(false);
    if (!p.ok) { setLoadError(p.message); return false; }
    setLoadError("");
    setItems(p.products);
    if (s.ok) setSellers(s.sellers);
    if (k.ok) setCats(k.categories);
    return true;
  }, []);

  useEffect(() => { if (configured) void reload(); }, [configured, reload]);

  const ok = (text: string) => { setErr(""); setMsg(text); };
  const fail = (text: string) => { setMsg(""); setErr(text); };
  /** After a successful write: refresh the list from the database and tell the storefront hooks to reload. */
  const afterWrite = async () => {
    window.dispatchEvent(new Event(CATALOG_UPDATED_EVENT));
    await reload();
  };

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter((p) => (statusFilter === "all" || p.status === statusFilter) && (!s || p.titleFa.toLowerCase().includes(s) || p.sellerName.toLowerCase().includes(s) || p.categoryName.includes(s) || p.id.includes(s)));
  }, [items, q, statusFilter]);

  if (!configured) {
    return (
      <div className="px-4 sm:px-6 py-8 max-w-3xl text-right" dir="rtl">
        <h1 className="text-2xl font-bold">محصولات و انبار</h1>
        <p role="alert" className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">
          مدیریت محصول فقط با دیتابیس Supabase کار می‌کند و این نسخه به Supabase وصل نیست؛ هیچ محصولی روی همین مرورگر ذخیره نمی‌شود.
          راه‌اندازی: فایل <span dir="ltr">SETUP-FA.md</span>.
        </p>
      </div>
    );
  }

  const setRow = (i: number, patch: Partial<Row>) => setForm((f) => ({ ...f, rows: f.rows.map((r, k) => (k === i ? { ...r, ...patch } : r)) }));

  const generateRows = () => {
    const sizes = parseSizes(genSizes), colors = parseList(genColors);
    const price = genPrice.trim(), stock = String(parseIntLoose(genStock, 0));
    const rows: Row[] = (sizes.length ? sizes : [NO_SIZE]).flatMap((size) => (colors.length ? colors : [NO_COLOR]).map((color) => {
      const old = form.rows.find((r) => r.size.toLowerCase() === size.toLowerCase() && r.color.toLowerCase() === color.toLowerCase());
      return old ?? { size, color, price, compareAt: "", quantity: stock, active: true, reserved: 0 };
    }));
    setForm((f) => ({ ...f, rows }));
  };

  const onImages = async (files: FileList | null) => {
    if (!files?.length) return;
    const added: FormImage[] = [];
    try {
      for (const file of Array.from(files)) {
        if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) { fail("فقط تصویر JPG، PNG یا WebP مجاز است."); return; }
        const dataUrl = await compressImage(file, 1200, 0.8);
        const blob = await (await fetch(dataUrl)).blob();
        if (blob.size > LIMITS.imageMaxBytes) { fail("حجم تصویر پس از فشرده‌سازی هم بیش از ۲ مگابایت است."); return; }
        added.push({ key: `n${Date.now()}-${added.length}`, input: { kind: "new", blob, mime: "image/jpeg", name: file.name }, preview: dataUrl });
      }
    } catch {
      fail("خطا در خواندن یا فشرده‌سازی تصویر.");
      return;
    }
    setErr("");
    setForm((f) => ({ ...f, images: [...f.images, ...added].slice(0, LIMITS.maxImages) }));
  };

  const onSave = async () => {
    if (busy) return;
    const productId = form.id ?? (pendingNewId.current ??= generateProductId());
    const rowsOk = form.rows.map((r) => ({ id: r.id, size: r.size, color: r.color, priceToman: parseIntLoose(r.price, NaN), compareAtToman: r.compareAt.trim() ? parseIntLoose(r.compareAt, NaN) : null, quantity: parseIntLoose(r.quantity, NaN), active: r.active }));
    setBusy(true);
    setMsg("");
    setErr("");
    const r = await saveAdminProduct(client(), {
      id: productId, sellerId: form.sellerId, categorySlug: form.categorySlug || null, titleFa: form.titleFa, descriptionFa: form.descriptionFa, status: form.status,
      images: form.images.map((i) => i.input), variants: rowsOk,
    });
    setBusy(false);
    if (!r.ok) { fail(r.message); return; }
    pendingNewId.current = null; // confirmed: the next new product gets a new id
    ok(r.created ? "محصول در دیتابیس ذخیره شد" : "تغییرات در دیتابیس ذخیره شد");
    if (r.deactivatedVariants) setMsg((m) => `${m} · ${r.deactivatedVariants} واریانت دارای سابقه‌ی سفارش غیرفعال شد`);
    if (r.cleanupFailed.length) setMsg((m) => `${m} · ${r.cleanupFailed.length} فایل تصویر قدیمی پاک نشد (فهرست: admin_list_orphan_images)`);
    setForm(emptyForm(form.sellerId));
    await afterWrite();
  };

  const changeStatus = async (p: AdminProduct, next: UiStatus) => {
    if (busy || next === p.status) return;
    if (next === "open") {
      const { blocking } = publishIssues(p);
      if (blocking.length) { fail(blocking.join(" · ")); return; }
    }
    setBusy(true);
    const r = await setAdminProductStatus(client(), p.id, next);
    setBusy(false);
    if (!r.ok) { fail(r.message); await reload(); return; }
    ok(`«${p.titleFa}»: ${STATUS_LABEL[next]}`);
    await afterWrite();
  };

  const onDelete = async (p: AdminProduct) => {
    if (busy) return;
    if (!confirm(`حذف «${p.titleFa}»؟ اگر سابقه‌ی سفارش داشته باشد حذف نمی‌شود و فقط بایگانی (بسته) می‌شود.`)) return;
    setBusy(true);
    const r = await deleteAdminProduct(client(), p.id);
    setBusy(false);
    if (!r.ok) { fail(r.message); return; }
    ok(r.result === "archived" ? "محصول سابقه‌ی سفارش دارد: بایگانی شد (بسته و غیرفعال)" : "محصول از دیتابیس حذف شد");
    if (r.cleanupFailed.length) setMsg((m) => `${m} · ${r.cleanupFailed.length} فایل تصویر پاک نشد`);
    await afterWrite();
  };

  const onImportFile = async (file: File | null) => {
    if (!file || busy) return;
    if (!form.sellerId) { fail("برای واردکردن CSV ابتدا فروشنده را در فرم انتخاب کن."); return; }
    setBusy(true);
    setCsvReport(null);
    try {
      const parsed = parseProductCsv(await file.text());
      const r = await importProductRows(client(), parsed.rows, { sellerId: form.sellerId, categories: cats, existing: items });
      if (!r.ok) { fail(r.message); await reload(); return; }
      const report = { ...r, rejected: [...parsed.rejected, ...r.rejected] };
      setCsvReport(report);
      ok(`${report.added} جدید · ${report.updated} به‌روزرسانی · ${report.skipped} بدون تغییر · ${report.rejected.length} ردشده`);
      await afterWrite();
    } catch {
      fail("واردکردن CSV ناموفق بود.");
    } finally {
      setBusy(false);
    }
  };

  const totalStock = items.reduce((a, p) => a + stockOf(p), 0);
  const editing = Boolean(form.id);

  return (
    <div className="px-4 sm:px-6 py-8 max-w-6xl" dir="rtl">
      <div className="mb-6 text-right">
        <h1 className="text-2xl font-bold">محصولات و انبار</h1>
        <p className="mt-1 text-sm text-[var(--secondary)]">{items.length} محصول · موجودی قابل‌فروش: {totalStock} · داده از دیتابیس</p>
        {msg && <p role="status" className="mt-2 text-sm text-emerald-700">{msg}</p>}
        {err && <p role="alert" className="mt-2 text-sm text-red-600">{err}</p>}
        {loadError && <p role="alert" className="mt-2 text-sm text-red-600">{loadError} <button type="button" className="underline" onClick={() => void reload()}>تلاش دوباره</button></p>}
      </div>

      <section className="mb-4 grid lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-right">
          <h2 className="font-bold mb-3">{editing ? "ویرایش محصول" : "افزودن محصول"}</h2>
          <div className="space-y-2">
            <input value={form.titleFa} onChange={(e) => setForm({ ...form, titleFa: e.target.value })} placeholder="نام" maxLength={LIMITS.titleMax} className={field} />
            <select value={form.sellerId} onChange={(e) => setForm({ ...form, sellerId: e.target.value })} disabled={editing} className={field} aria-label="فروشنده">
              <option value="">فروشنده…</option>
              {sellers.map((s) => <option key={s.id} value={s.id}>{s.name}{s.status !== "approved" ? " (تأییدنشده)" : ""}</option>)}
            </select>
            <select value={form.categorySlug} onChange={(e) => setForm({ ...form, categorySlug: e.target.value })} className={field} aria-label="دسته">
              <option value="">بدون دسته</option>
              {cats.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
            </select>
            <textarea value={form.descriptionFa} onChange={(e) => setForm({ ...form, descriptionFa: e.target.value })} placeholder="توضیحات" maxLength={LIMITS.descriptionMax} rows={2} className={field} />
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as UiStatus })} className={field} aria-label="وضعیت">
              {(Object.keys(STATUS_LABEL) as UiStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>

            <div className="rounded-xl border border-dashed border-[var(--border)] p-2 space-y-2">
              <p className="text-xs text-[var(--secondary)]">ساخت سریع واریانت‌ها (سایز × رنگ)</p>
              <div className="grid grid-cols-2 gap-2">
                <input value={genSizes} onChange={(e) => setGenSizes(e.target.value)} placeholder="سایزها: S, M, L" className={field} dir="ltr" />
                <input value={genColors} onChange={(e) => setGenColors(e.target.value)} placeholder="رنگ‌ها: Black, White" className={field} dir="ltr" />
                <input value={genPrice} onChange={(e) => setGenPrice(e.target.value)} placeholder="قیمت (تومان)" className={field} dir="ltr" inputMode="numeric" />
                <input value={genStock} onChange={(e) => setGenStock(e.target.value)} placeholder="موجودی هر واریانت" className={field} dir="ltr" inputMode="numeric" />
              </div>
              <button type="button" onClick={generateRows} className="text-xs rounded-full border border-[var(--border)] px-3 py-1">ساخت / به‌روزرسانی ردیف‌ها</button>
            </div>

            <div className="space-y-1">
              {form.rows.map((r, i) => (
                <div key={r.id ?? `n${i}`} className="grid grid-cols-[1fr_1fr_1.2fr_1.2fr_0.8fr_auto] gap-1 items-center">
                  <input value={r.size} onChange={(e) => setRow(i, { size: e.target.value })} placeholder="سایز" aria-label="سایز" className={field} dir="ltr" />
                  <input value={r.color} onChange={(e) => setRow(i, { color: e.target.value })} placeholder="رنگ" aria-label="رنگ" className={field} dir="ltr" />
                  <input value={r.price} onChange={(e) => setRow(i, { price: e.target.value })} placeholder="قیمت" aria-label="قیمت" className={field} dir="ltr" inputMode="numeric" />
                  <input value={r.compareAt} onChange={(e) => setRow(i, { compareAt: e.target.value })} placeholder="قبل از تخفیف" aria-label="قیمت قبل از تخفیف" className={field} dir="ltr" inputMode="numeric" />
                  <input value={r.quantity} onChange={(e) => setRow(i, { quantity: e.target.value })} placeholder="موجودی" aria-label="موجودی" title={r.reserved ? `${r.reserved} عدد رزرو شده` : undefined} className={field} dir="ltr" inputMode="numeric" />
                  <span className="flex items-center gap-1">
                    <input type="checkbox" checked={r.active} onChange={(e) => setRow(i, { active: e.target.checked })} aria-label="فعال" />
                    <button type="button" aria-label="حذف ردیف" className="text-red-600 text-xs" onClick={() => setForm((f) => ({ ...f, rows: f.rows.filter((_, k) => k !== i) }))}>✕</button>
                  </span>
                </div>
              ))}
              <button type="button" onClick={() => setForm((f) => ({ ...f, rows: [...f.rows, blankRow()] }))} className="text-xs rounded-full border border-[var(--border)] px-3 py-1">+ واریانت</button>
            </div>

            <label className="block text-xs text-[var(--secondary)]">
              عکس (JPG/PNG/WebP، حداکثر ۲ مگابایت، تا {LIMITS.maxImages} عدد؛ در Supabase Storage ذخیره می‌شود)
              <input type="file" accept={IMAGE_TYPES.join(",")} multiple onChange={(e) => { void onImages(e.target.files); e.target.value = ""; }} className="mt-1 block w-full text-sm" />
            </label>
            {form.images.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {form.images.map((i) => (
                  <div key={i.key} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={i.preview} alt="" className="h-16 w-16 rounded-lg object-cover border border-[var(--border)]" />
                    <button type="button" aria-label="حذف تصویر" onClick={() => setForm((f) => ({ ...f, images: f.images.filter((x) => x.key !== i.key) }))} className="absolute -top-1 -left-1 rounded-full bg-white border text-xs w-5 h-5">✕</button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => void onSave()} className="flex-1 rounded-full bg-[var(--foreground)] py-2.5 text-sm text-[var(--background)] disabled:opacity-50">
                {busy ? "در حال ذخیره…" : editing ? "ذخیره‌ی تغییرات" : "افزودن محصول"}
              </button>
              <button type="button" disabled={busy} onClick={() => { pendingNewId.current = null; setForm(emptyForm(form.sellerId)); }} className="rounded-full border border-[var(--border)] px-4 text-sm">{editing ? "انصراف" : "پاک‌کردن فرم"}</button>
            </div>
            <p className="text-[11px] text-[var(--secondary)]">انتشار (منتشرشده) فقط برای فروشنده‌ی تأییدشده و حداقل یک واریانت فعال با قیمت ممکن است؛ پیش‌فرض پیش‌نویس است.</p>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-right space-y-4">
          <div>
            <h2 className="font-bold mb-2">ورود از اکسل</h2>
            <p className="text-xs text-[var(--secondary)] mb-2">CSV UTF-8 · nameFa, category, price, stock, sizes, colors · فروشنده از فرم کناری · پیش‌نویس ساخته می‌شود · موجودی برای هر واریانت</p>
            <input type="file" accept=".csv,text/csv,.txt" disabled={busy} onChange={(e) => { void onImportFile(e.target.files?.[0] || null); e.target.value = ""; }} className="block w-full text-sm" />
            {csvReport && (
              <div className="mt-3 rounded-xl border border-[var(--border)] p-3 text-xs" role="status">
                <p>{csvReport.added} محصول جدید (پیش‌نویس) · {csvReport.updated} به‌روزرسانی · {csvReport.skipped} بدون تغییر · {csvReport.rejected.length} ردیف ردشده</p>
                {csvReport.rejected.length > 0 && <ul className="mt-2 max-h-40 overflow-y-auto list-disc pr-4 text-red-600">{csvReport.rejected.map((r) => <li key={r}>{r}</li>)}</ul>}
                <button type="button" className="mt-2 text-[var(--secondary)] underline" onClick={() => setCsvReport(null)}>بستن گزارش</button>
              </div>
            )}
          </div>
          <div>
            <h2 className="font-bold mb-2">فیلتر وضعیت</h2>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as UiStatus | "all")} className={field}>
              <option value="all">همه</option>
              {(Object.keys(STATUS_LABEL) as UiStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </div>
        </div>
      </section>

      <div className="mb-3 flex flex-wrap items-center gap-3 justify-between">
        <h2 className="font-bold text-right">لیست</h2>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو..." className="w-full max-w-xs rounded-full border border-[var(--border)] px-4 py-1.5 text-sm bg-white text-right" />
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[var(--border)] mb-8">
        <table className="w-full text-sm min-w-[800px]">
          <thead className="bg-[var(--muted)]">
            <tr>
              {["نام", "فروشنده", "دسته", "وضعیت", "قیمت", "موجودی", "عملیات"].map((h) => <th key={h} className="text-right px-3 py-3 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} className="px-3 py-6 text-center text-[var(--secondary)]">در حال بارگذاری…</td></tr>}
            {!loading && !loadError && filtered.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-[var(--secondary)]">محصولی نیست.</td></tr>}
            {filtered.map((p) => (
              <tr key={p.id} className="border-t border-[var(--border)]">
                <td className="px-3 py-2.5 font-medium text-right">
                  {p.titleFa}
                  {!p.images.length && <span className="block text-[10px] text-[var(--secondary)]">بدون عکس</span>}
                </td>
                <td className="px-3 py-2.5 text-[var(--secondary)] text-right">{p.sellerName}{p.sellerStatus !== "approved" && <span className="block text-[10px] text-amber-700">تأییدنشده</span>}</td>
                <td className="px-3 py-2.5 text-[var(--secondary)] text-right">{p.categoryName || "—"}</td>
                <td className="px-3 py-2.5 text-right">
                  <select value={p.status} disabled={busy} onChange={(e) => void changeStatus(p, e.target.value as UiStatus)} className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs bg-white" aria-label={`وضعیت ${p.titleFa}`}>
                    {(Object.keys(STATUS_LABEL) as UiStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                  </select>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{priceRange(p)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{stockOf(p)}</td>
                <td className="px-3 py-2.5 text-right">
                  <div className="flex flex-wrap gap-1 justify-start">
                    <button type="button" disabled={busy} onClick={() => { pendingNewId.current = null; setForm(fromProduct(p)); setMsg(""); setErr(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="text-xs rounded-full border border-[var(--border)] px-2.5 py-1">ویرایش</button>
                    <button type="button" disabled={busy} onClick={() => void onDelete(p)} className="text-xs rounded-full text-red-600 border border-red-200 px-2.5 py-1">حذف</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
