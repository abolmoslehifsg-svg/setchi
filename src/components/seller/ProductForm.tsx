"use client";

import { useEffect, useRef, useState } from "react";
import Image from "@/components/SafeImage";
import { useSeller } from "@/components/seller/SellerGate";
import { ProductStatusBadge } from "@/components/seller/StatusBadge";
import { IMAGE_TYPES, LIMITS } from "@/lib/admin-products-model";
import { compressImage } from "@/lib/image";
import { getProduct, listCategories, saveProduct } from "@/lib/seller/client";
import {
  emptyForm, emptyVariant, validateSellerForm, variantsFromRows,
  type FormImage, type SellerForm,
} from "@/lib/seller/model";

const input = "mt-1 h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm";

export default function ProductForm({ productId }: { productId: string | null }) {
  const { seller, client } = useSeller();
  const [form, setForm] = useState<SellerForm>(emptyForm());
  const [status, setStatus] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [cats, setCats] = useState<{ slug: string; name: string }[]>([]);
  const [loading, setLoading] = useState(!!productId);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const c = await listCategories(client);
      if (alive && c.ok) setCats(c.categories);
      if (!productId) return;
      const r = await getProduct(client, productId);
      if (!alive) return;
      setLoading(false);
      if (!r.ok) { setErr(r.message); return; }
      const d = r.data;
      setStatus(d.status);
      setNote(d.review_note);
      setForm({
        id: d.id, titleFa: d.title_fa, descriptionFa: d.description_fa ?? "", categorySlug: d.category_slug ?? "",
        variants: d.variants.length ? variantsFromRows(d.variants.map((v) => ({ ...v, sku: v.sku ?? "" }))) : [emptyVariant()],
        images: d.images.map((i) => ({ kind: "existing", url: i.url, storagePath: i.storage_path })),
      });
    })();
    return () => { alive = false; };
  }, [client, productId]);

  const patch = (p: Partial<SellerForm>) => setForm((f) => ({ ...f, ...p }));
  const setVariant = (i: number, p: Partial<SellerForm["variants"][number]>) =>
    setForm((f) => ({ ...f, variants: f.variants.map((v, j) => (j === i ? { ...v, ...p } : v)) }));

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setErr("");
    try {
      const added: FormImage[] = [];
      for (const file of Array.from(files)) {
        if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) { setErr("فقط تصویر JPG، PNG یا WebP مجاز است."); return; }
        const dataUrl = await compressImage(file, 1200, 0.8);
        const blob = await (await fetch(dataUrl)).blob();
        if (blob.size > LIMITS.imageMaxBytes) { setErr("حجم تصویر پس از فشرده‌سازی هم بیش از ۲ مگابایت است."); return; }
        added.push({ kind: "new", blob, mime: "image/jpeg", preview: dataUrl });
      }
      setForm((f) => ({ ...f, images: [...f.images, ...added].slice(0, LIMITS.maxImages) }));
    } catch {
      setErr("خطا در خواندن یا فشرده‌سازی تصویر.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const moveImage = (i: number, d: number) =>
    setForm((f) => {
      const a = [...f.images]; const j = i + d;
      if (j < 0 || j >= a.length) return f;
      [a[i], a[j]] = [a[j], a[i]];
      return { ...f, images: a };
    });

  const submit = async (send: boolean) => {
    setErr(""); setMsg("");
    const problem = validateSellerForm(form, send);
    if (problem) { setErr(problem); return; }
    setBusy(true);
    const r = await saveProduct(client, seller.id, form, send);
    setBusy(false);
    if (!r.ok) { setErr(r.message); return; }
    setStatus(r.status);
    setNote(null);
    setMsg(r.needsReview && r.status === "pending_review" ? "ذخیره شد و برای بازبینی ارسال شد؛ پس از تأیید مدیر منتشر می‌شود." : r.status === "draft" ? "پیش‌نویس ذخیره شد." : "ذخیره شد.");
    if (r.cleanupFailed.length) setMsg((m) => `${m} (حذف ${r.cleanupFailed.length} فایل قدیمی انجام نشد؛ اثری روی فروشگاه ندارد.)`);
    // After creating, switch the URL to the edit form of the new product (no reload, static export friendly).
    setForm((f) => ({ ...f, id: r.productId }));
    if (!productId && typeof window !== "undefined") window.history.replaceState(null, "", `?id=${r.productId}`);
    const fresh = await getProduct(client, r.productId);
    if (fresh.ok) setForm((f) => ({ ...f, images: fresh.data.images.map((i) => ({ kind: "existing", url: i.url, storagePath: i.storage_path })), variants: variantsFromRows(fresh.data.variants.map((v) => ({ ...v, sku: v.sku ?? "" }))) }));
  };

  if (loading) return <p role="status" className="text-[var(--secondary)]">در حال بارگذاری محصول…</p>;
  const isActive = status === "active";
  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(true); }} className="space-y-6" noValidate>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{form.id ? "ویرایش محصول" : "محصول جدید"}</h1>
        {status && <ProductStatusBadge status={status} />}
      </div>
      {status === "rejected" && note && <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">دلیل رد توسط مدیر: {note}</p>}
      {isActive && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">این محصول منتشر شده است. تغییر نام، توضیحات، دسته، قیمت، سایز/رنگ یا عکس‌ها آن را برای بازبینی مجدد می‌فرستد و تا تأیید مدیر از فروشگاه برداشته می‌شود. تغییر موجودی بدون بازبینی است.</p>}
      {err && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{err}</p>}
      {msg && <p role="status" className="rounded-xl border border-green-300 bg-green-50 p-3 text-sm text-green-900">{msg}</p>}

      <section className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">نام محصول<input className={input} value={form.titleFa} maxLength={LIMITS.titleMax} onChange={(e) => patch({ titleFa: e.target.value })} /></label>
        <label className="text-sm sm:col-span-2">توضیحات<textarea className={`${input} h-28 py-2`} value={form.descriptionFa} maxLength={LIMITS.descriptionMax} onChange={(e) => patch({ descriptionFa: e.target.value })} /></label>
        <label className="text-sm">دسته
          <select className={input} value={form.categorySlug} onChange={(e) => patch({ categorySlug: e.target.value })}>
            <option value="">انتخاب کن</option>
            {cats.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </label>
      </section>

      <section aria-labelledby="pf-img">
        <h2 id="pf-img" className="mb-2 font-semibold">عکس‌ها <span className="text-xs font-normal text-[var(--secondary)]">(حداکثر {LIMITS.maxImages}، JPG/PNG/WebP، هر کدام تا ۲ مگابایت؛ عکس اول تصویر اصلی است)</span></h2>
        <ul className="flex flex-wrap gap-3">
          {form.images.map((im, i) => (
            <li key={i} className="w-28">
              <span className="relative block h-36 overflow-hidden rounded-xl bg-[var(--muted)]">
                <Image src={im.kind === "new" ? im.preview : im.url} alt={`عکس ${i + 1}`} fill className="object-cover" sizes="112px" unoptimized />
              </span>
              <div className="mt-1 flex justify-between">
                <button type="button" aria-label="جلوتر" onClick={() => moveImage(i, -1)} className="min-h-11 min-w-11 text-sm">→</button>
                <button type="button" aria-label="حذف عکس" onClick={() => patch({ images: form.images.filter((_, j) => j !== i) })} className="min-h-11 min-w-11 text-sm text-red-700">✕</button>
                <button type="button" aria-label="عقب‌تر" onClick={() => moveImage(i, 1)} className="min-h-11 min-w-11 text-sm">←</button>
              </div>
            </li>
          ))}
        </ul>
        {form.images.length < LIMITS.maxImages && (
          <label className="btn btn-ghost mt-2 inline-flex min-h-11 cursor-pointer items-center px-4 text-sm">
            افزودن عکس
            <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(",")} multiple className="sr-only" onChange={(e) => void addFiles(e.target.files)} />
          </label>
        )}
      </section>

      <section aria-labelledby="pf-var">
        <h2 id="pf-var" className="mb-2 font-semibold">واریانت‌ها (سایز / رنگ) <span className="text-xs font-normal text-[var(--secondary)]">قیمت‌ها به تومان</span></h2>
        <div className="space-y-3">
          {form.variants.map((v, i) => (
            <fieldset key={i} className="grid grid-cols-2 gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 lg:grid-cols-7">
              <legend className="px-1 text-xs text-[var(--secondary)]">واریانت {i + 1}{v.reserved ? ` · رزرو: ${v.reserved}` : ""}</legend>
              <label className="text-xs">سایز<input className={input} value={v.size} onChange={(e) => setVariant(i, { size: e.target.value })} /></label>
              <label className="text-xs">رنگ<input className={input} value={v.color} onChange={(e) => setVariant(i, { color: e.target.value })} /></label>
              <label className="text-xs">قیمت<input inputMode="numeric" className={input} value={v.priceToman} onChange={(e) => setVariant(i, { priceToman: e.target.value })} /></label>
              <label className="text-xs">قیمت قبل از تخفیف<input inputMode="numeric" className={input} value={v.compareToman} onChange={(e) => setVariant(i, { compareToman: e.target.value })} /></label>
              <label className="text-xs">موجودی<input inputMode="numeric" className={input} value={v.quantity} onChange={(e) => setVariant(i, { quantity: e.target.value })} /></label>
              <label className="text-xs">SKU<input dir="ltr" className={input} value={v.sku} onChange={(e) => setVariant(i, { sku: e.target.value })} /></label>
              <div className="flex items-end gap-3 text-xs">
                <label className="flex min-h-11 items-center gap-1"><input type="checkbox" checked={v.active} onChange={(e) => setVariant(i, { active: e.target.checked })} />فعال</label>
                {form.variants.length > 1 && <button type="button" onClick={() => patch({ variants: form.variants.filter((_, j) => j !== i) })} className="min-h-11 text-red-700">حذف</button>}
              </div>
            </fieldset>
          ))}
        </div>
        {form.variants.length < LIMITS.maxVariants && <button type="button" onClick={() => patch({ variants: [...form.variants, emptyVariant()] })} className="btn btn-ghost mt-2 min-h-11 px-4 text-sm">+ واریانت</button>}
      </section>

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className="btn btn-cta min-h-11 px-6 text-sm disabled:opacity-50">{busy ? "در حال ذخیره…" : isActive ? "ذخیره و ارسال برای بازبینی" : "ارسال برای بازبینی"}</button>
        {!isActive && <button type="button" disabled={busy} onClick={() => void submit(false)} className="btn btn-ghost min-h-11 px-6 text-sm disabled:opacity-50">ذخیره به‌عنوان پیش‌نویس</button>}
      </div>
    </form>
  );
}
