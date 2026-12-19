"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "@/components/SafeImage";
import { formatPrice, productHref, unavailableLabel } from "@/data/products";
import { BUILTIN_CATEGORIES } from "@/lib/categories";
import { useLiveCatalog } from "@/lib/use-live-catalog";
import { authMode, useCustomerSession } from "@/lib/customer-auth";
import { preparePhoto } from "@/lib/style-advisor/photo";
import { deleteRemoteAll, deleteRemotePhoto, getRemotePhotoUrl, loadRemoteProfile, saveRemoteProfile, uploadRemotePhoto } from "@/lib/style-advisor/profile-sync";
import { COLOR_LABEL, buildAdvice } from "@/lib/style-advisor/engine";
import {
  COLOR_IDS, EMPTY_DRAFT, FIT_IDS, RANGES, STYLE_IDS, clearSavedProfile, hasAnyInput, loadSavedProfile, profileToDraft, saveProfile,
  validateDraft, validatePhotoFile, type NumericField, type ProfileDraft, type StyleProfile,
} from "@/lib/style-advisor/profile";
import type { FitPreference } from "@/types";

const STYLE_LABEL: Record<string, string> = { streetwear: "استریت‌ویر", casual: "کژوال", sporty: "اسپرتی", minimalist: "مینیمال", modern: "مدرن", "smart-casual": "اسمارت‌کژوال" };
const FIT_LABEL: Record<FitPreference, string> = { oversized: "گشاد / اورسایز", regular: "معمولی", slim: "جمع‌وجور" };
const input = "w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm";
const chip = (on: boolean) => `rounded-full px-4 py-2 text-sm font-medium ${on ? "bg-[var(--foreground)] text-[var(--background)]" : "bg-[var(--muted)]"}`;
const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function NumField({ id, label, value, error, onChange }: { id: NumericField; label: string; value: string; error?: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-sm">
      <span className="text-xs text-[var(--secondary)]">{label} (سانتی‌متر، اختیاری)</span>
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" dir="ltr" className={`${input} mt-1`} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} placeholder={`${RANGES[id].min}–${RANGES[id].max}`} />
      {error && <span id={`${id}-err`} role="alert" className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}

export function StyleAdvisor() {
  const { products, ready, error: catalogError } = useLiveCatalog();
  const [draft, setDraft] = useState<ProfileDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<Partial<Record<NumericField, string>>>({});
  const [profile, setProfile] = useState<StyleProfile | null>(null);
  const [notice, setNotice] = useState("");
  const [remember, setRemember] = useState(false);
  const [hasSaved, setHasSaved] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState("");
  const urlRef = useRef<string | null>(null);
  // signed-in (Supabase) customers can save to their account: same data on every device
  const { user } = useCustomerSession();
  const uid = user?.source === "supabase" ? user.id : undefined;
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [photoRemote, setPhotoRemote] = useState(false);
  const [busy, setBusy] = useState(false);

  // a previously saved profile (only if the user chose to save it) pre-fills the form; it never auto-submits
  useEffect(() => {
    const saved = loadSavedProfile();
    if (saved) { setDraft(profileToDraft(saved)); setRemember(true); setHasSaved(true); }
  }, []);
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  // the account copy (if any) replaces the form and shows the saved photo; it never auto-submits
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    void (async () => {
      const r = await loadRemoteProfile(uid);
      if (!alive) return;
      if (!r.ok) { setNotice(r.error); return; }
      if (r.value.profile) { setDraft(profileToDraft(r.value.profile)); setRemember(true); setHasSaved(true); }
      if (r.value.hasPhoto) {
        const u = await getRemotePhotoUrl(uid);
        if (alive && u.ok) { setPhotoUrl(u.value); setPhotoRemote(true); }
      }
    })();
    return () => { alive = false; };
  }, [uid]);

  const set = <K extends keyof ProfileDraft>(k: K, v: ProfileDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setNotice("");
    const r = validateDraft(draft);
    if (!r.ok) { setErrors(r.errors); setProfile(null); return; }
    setErrors({});
    if (!hasAnyInput(r.profile)) { setProfile(null); setNotice("همه‌ی فیلدها اختیاری‌اند، اما برای پیشنهاد حداقل یکی را انتخاب کن (مثلاً یک استایل یا رنگ)."); return; }
    setProfile(r.profile);
    if (uid) { if (remember) void saveToAccount(uid, r.profile); return; }
    if (remember) {
      if (saveProfile(r.profile)) setHasSaved(true);
      else setNotice("ذخیره روی این دستگاه ممکن نشد (حافظه‌ی مرورگر بسته یا پر است)؛ پیشنهادها نمایش داده شدند.");
    } else if (hasSaved) { clearSavedProfile(); setHasSaved(false); }
  };

  /** Profile first, then the photo (if a new one was chosen). Each failure is reported; suggestions are shown either way. */
  const saveToAccount = async (userId: string, p: StyleProfile) => {
    setBusy(true);
    try {
      const saved = await saveRemoteProfile(userId, p);
      if (!saved.ok) { setNotice(`${saved.error} پیشنهادها نمایش داده شدند.`); return; }
      setHasSaved(true);
      clearSavedProfile(); // the account copy replaces any copy kept on this device
      if (pendingPhoto) {
        const up = await uploadRemotePhoto(userId, await preparePhoto(pendingPhoto));
        if (!up.ok) { setNotice(`اطلاعات ذخیره شد، اما ${up.error}`); return; }
        setPendingPhoto(null); setPhotoRemote(true);
      }
      setNotice("در حساب تو ذخیره شد؛ روی دستگاه‌های دیگر هم با ورود به حساب در دسترس است.");
    } finally { setBusy(false); }
  };

  const forget = async () => {
    if (uid) {
      setBusy(true);
      const r = await deleteRemoteAll(uid);
      setBusy(false);
      if (!r.ok) { setNotice(r.error); return; }
    }
    clearSavedProfile(); onPhoto(null); setPhotoRemote(false);
    setHasSaved(false); setRemember(false); setDraft(EMPTY_DRAFT); setProfile(null);
    setNotice(uid ? "اطلاعات و عکس از حساب تو حذف شد." : "اطلاعات ذخیره‌شده از این دستگاه پاک شد.");
  };

  const onPhoto = (f: File | null) => {
    setPhotoError("");
    if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; }
    setPhotoUrl(null); setPendingPhoto(null); setPhotoRemote(false);
    if (!f) return;
    const bad = validatePhotoFile(f);
    if (bad) { setPhotoError(bad); return; }
    urlRef.current = URL.createObjectURL(f); // preview; uploaded only on "save to my account"
    setPhotoUrl(urlRef.current);
    setPendingPhoto(f);
  };

  /** Removes the photo shown: a saved one is deleted from the account, a not-yet-saved one just disappears. */
  const removePhoto = async () => {
    if (uid && photoRemote) {
      setBusy(true);
      const r = await deleteRemotePhoto(uid);
      setBusy(false);
      if (!r.ok) { setPhotoError(r.error); return; }
    }
    onPhoto(null);
  };

  const advice = useMemo(() => (profile ? buildAdvice(profile, ready ? products : []) : null), [profile, products, ready]);

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-10 lg:py-16" dir="rtl">
      <header className="mb-8 text-center">
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">مشاور استایل ستچی</h1>
        <p className="mt-2 text-[var(--secondary)]">پیشنهادهای شخصی برای برش، رنگ و ترکیب لباس — فقط اگر خودت بخواهی.</p>
        <p className="mt-2 text-xs text-[var(--secondary)] leading-relaxed">
          همه‌ی بخش‌ها اختیاری‌اند و پیشنهادها فقط «ایده» هستند، نه قضاوت یا قانون. تا خودت گزینه‌ی ذخیره را نزنی، چیزی ذخیره یا ارسال نمی‌شود؛ اگر وارد حساب شده باشی می‌توانی اطلاعات و عکس را خصوصی در حسابت نگه داری تا روی دستگاه‌های دیگر هم باشد.
          جست‌وجو و خرید معمولی سایت بدون این بخش کار می‌کند.
        </p>
      </header>

      <form onSubmit={submit} noValidate className="space-y-6 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-6 text-right">
        <section>
          <h2 className="font-semibold mb-3">قد</h2>
          <div className="max-w-xs"><NumField id="heightCm" label="قد" value={draft.heightCm} error={errors.heightCm} onChange={(v) => set("heightCm", v)} /></div>
        </section>

        <details className="rounded-xl border border-dashed border-[var(--border)] p-3">
          <summary className="cursor-pointer text-sm font-medium">اندازه‌های بدن (اختیاری — فقط برای پیشنهاد سایز)</summary>
          <p className="mt-2 text-xs text-[var(--secondary)]">برای حدس سایت شروع استفاده می‌شود؛ هیچ‌وقت برای قضاوت درباره‌ی تناسب بدن نیست.</p>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <NumField id="chestCm" label="دور سینه" value={draft.chestCm} error={errors.chestCm} onChange={(v) => set("chestCm", v)} />
            <NumField id="waistCm" label="دور کمر" value={draft.waistCm} error={errors.waistCm} onChange={(v) => set("waistCm", v)} />
            <NumField id="hipsCm" label="دور باسن" value={draft.hipsCm} error={errors.hipsCm} onChange={(v) => set("hipsCm", v)} />
            <NumField id="shouldersCm" label="عرض شانه" value={draft.shouldersCm} error={errors.shouldersCm} onChange={(v) => set("shouldersCm", v)} />
            <NumField id="inseamCm" label="فاصله‌ی فاق تا مچ" value={draft.inseamCm} error={errors.inseamCm} onChange={(v) => set("inseamCm", v)} />
          </div>
        </details>

        <section>
          <h2 className="font-semibold mb-3">برش مورد علاقه</h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="برش">
            {FIT_IDS.map((f) => <button key={f} type="button" aria-pressed={draft.fit === f} onClick={() => set("fit", draft.fit === f ? "" : f)} className={chip(draft.fit === f)}>{FIT_LABEL[f]}</button>)}
          </div>
        </section>

        <section>
          <h2 className="font-semibold mb-3">استایل‌های مورد علاقه</h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="استایل">
            {STYLE_IDS.map((s) => <button key={s} type="button" aria-pressed={draft.styles.includes(s)} onClick={() => set("styles", toggle(draft.styles, s))} className={chip(draft.styles.includes(s))}>{STYLE_LABEL[s]}</button>)}
          </div>
        </section>

        <section>
          <h2 className="font-semibold mb-3">رنگ‌های مورد علاقه</h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="رنگ">
            {COLOR_IDS.map((c) => <button key={c} type="button" aria-pressed={draft.colors.includes(c)} onClick={() => set("colors", toggle(draft.colors, c))} className={chip(draft.colors.includes(c))}>{COLOR_LABEL[c]}</button>)}
          </div>
        </section>

        <section>
          <h2 className="font-semibold mb-1">عکس (اختیاری)</h2>
          <p className="text-xs text-[var(--secondary)] mb-2" data-testid="photo-note">
            {uid
              ? "لازم نیست. اگر «ذخیره در حساب من» را بزنی، عکس خصوصی در حساب خودت نگه داشته می‌شود و فقط خودت می‌بینی‌اش؛ تحلیل نمی‌شود و برای پیشنهادها استفاده نمی‌شود."
              : "لازم نیست. عکس فقط همین‌جا روی دستگاه تو نمایش داده می‌شود و آپلود یا تحلیل نمی‌شود. برای نگه‌داشتن عکس روی حساب، وارد شو."}
          </p>
          <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="عکس اختیاری" onChange={(e) => onPhoto(e.target.files?.[0] ?? null)} className="block w-full text-sm" />
          {photoError && <p role="alert" className="mt-1 text-xs text-red-600">{photoError}</p>}
          {photoUrl && (
            <div className="mt-2 flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoUrl} alt="پیش‌نمایش عکس" className="h-20 w-16 rounded-lg object-cover border border-[var(--border)]" />
              <button type="button" onClick={() => void removePhoto()} disabled={busy} className="text-xs underline text-[var(--secondary)]">{uid && photoRemote ? "حذف عکس از حساب" : "حذف عکس"}</button>
            </div>
          )}
        </section>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          {uid ? "ذخیره در حساب من (اطلاعات بالا و عکس، روی همه‌ی دستگاه‌ها)" : "اطلاعات بالا (بدون عکس) فقط روی همین دستگاه ذخیره شود"}
        </label>
        {!uid && authMode() === "supabase" && <p className="text-xs text-[var(--secondary)]"><Link href="/auth/login/" className="underline">وارد حساب شو</Link> تا اطلاعات و عکس روی همه‌ی دستگاه‌هایت در دسترس باشد.</p>}
        {notice && <p role="status" className="text-sm text-[var(--secondary)]">{notice}</p>}
        <div className="flex flex-col sm:flex-row gap-2">
          <button type="submit" disabled={busy} className="rounded-full bg-[var(--foreground)] px-6 py-3 text-sm font-medium text-[var(--background)] hover:bg-[var(--accent)]">نمایش پیشنهادها</button>
          {(hasSaved || photoRemote) && <button type="button" onClick={() => void forget()} disabled={busy} className="rounded-full border border-[var(--border)] px-6 py-3 text-sm">{uid ? "حذف اطلاعات و عکس از حساب" : "حذف اطلاعات ذخیره‌شده"}</button>}
        </div>
      </form>

      {advice && (
        <section aria-live="polite" className="mt-10 space-y-8 text-right">
          <h2 className="text-2xl font-bold">پیشنهادها برای تو</h2>
          <p className="text-xs text-[var(--secondary)]">این‌ها ایده‌اند؛ هر چیزی که خودت دوست داری و راحتی‌ات را بیشتر می‌کند، انتخاب درست است.</p>

          <div className="grid gap-3 sm:grid-cols-2">
            {[...advice.fitTips, ...advice.styleTips, ...advice.proportionTips].map((t) => (
              <article key={t.id} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
                <h3 className="font-semibold">{t.title}</h3>
                <p className="mt-1 text-sm text-[var(--secondary)] leading-relaxed">{t.text}</p>
              </article>
            ))}
          </div>

          {advice.measurementNotes.length > 0 && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4" data-testid="measurement-notes">
              <h3 className="font-semibold">اندازه‌هایت چطور استفاده شد</h3>
              <ul className="mt-2 space-y-2 text-sm text-[var(--secondary)]">
                {advice.measurementNotes.map((n) => <li key={n.field}><span className="font-medium text-[var(--foreground)]">{n.label} ({n.value}):</span> {n.usedFor}</li>)}
              </ul>
            </div>
          )}

          {advice.sizeHints.length > 0 && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
              <h3 className="font-semibold">سایز تقریبی برای شروع</h3>
              <ul className="mt-1 text-sm text-[var(--secondary)] list-disc pr-5">
                {advice.sizeHints.map((h) => <li key={h.kind}>{h.kind === "top" ? "بالاتنه" : "شلوار"}: {h.size}{h.alternatives.length > 0 && ` (یا ${h.alternatives.join("، ")})`} (بر اساس {h.basis})</li>)}
              </ul>
              <p className="mt-1 text-xs text-[var(--secondary)]">این‌ها تخمین کلی‌اند، نه سایز قطعی. هر جا محصول جدول سایز دارد، همان تعیین‌کننده است و زیر محصول «تأییدشده با جدول سایز» نوشته می‌شود.</p>
            </div>
          )}

          <div data-testid="color-advice">
            <h3 className="font-semibold mb-2">رنگ‌ها</h3>
            {advice.color.liked.length > 0 && (
              <p className="mb-2 text-sm">رنگ‌های مورد علاقه‌ی تو: {advice.color.liked.map((c) => COLOR_LABEL[c]).join("، ")}</p>
            )}
            {advice.color.complementary.length > 0 && <h4 className="mb-1 text-sm font-medium text-[var(--secondary)]">ایده‌های مکمل</h4>}
            <ul className="grid gap-2 sm:grid-cols-2">
              {advice.color.complementary.map((c) => (
                <li key={c.id} className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm"><span className="font-medium">{c.labelFa}</span><span className="block text-xs text-[var(--secondary)]">{c.noteFa}</span></li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-[var(--secondary)]">{advice.color.limitationFa}</p>
          </div>

          {advice.outfits.length > 0 && (
            <div data-testid="outfits">
              <h3 className="font-semibold mb-2">ست‌های پیشنهادی از محصولات موجود</h3>
              <ul className="grid gap-3 sm:grid-cols-2">
                {advice.outfits.map((o) => (
                  <li key={`${o.top.id}-${o.bottom.id}`} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">
                    <p>
                      <Link href={productHref(o.top.id)} className="font-medium underline">{o.top.nameFa}</Link> + <Link href={productHref(o.bottom.id)} className="font-medium underline">{o.bottom.nameFa}</Link>
                      {o.shoes && <> + <Link href={productHref(o.shoes.id)} className="font-medium underline">{o.shoes.nameFa}</Link></>}
                    </p>
                    <p className="mt-1 text-xs text-[var(--secondary)]">{o.reasons.join(" · ")}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="font-semibold mb-2">محصولات موجود که شاید دوست داشته باشی</h3>
            {!ready && <p className="text-sm text-[var(--secondary)]">در حال بارگذاری محصولات…</p>}
            {ready && catalogError && <p role="alert" className="text-sm text-red-600">محصولات در دسترس نیست: {catalogError}</p>}
            {ready && advice.excludedBySize > 0 && <p className="mb-2 text-xs text-[var(--secondary)]">{advice.excludedBySize} محصول به‌خاطر اینکه طبق جدول سایز خودشان سایز موجود و هماهنگی برایت ندارند نمایش داده نشدند.</p>}
            {ready && !catalogError && advice.picks.length === 0 && (
              <p className="text-sm text-[var(--secondary)]">فعلاً محصول موجودی که با این انتخاب‌ها بخواند پیدا نشد. می‌توانی انتخاب‌ها را عوض کنی یا <Link href="/products/" className="underline">همه‌ی محصولات</Link> را ببینی.</p>
            )}
            {advice.picks.length > 0 && (
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4">
                {advice.picks.map(({ product: p, explanation, size }) => (
                  <li key={p.id}>
                    <Link href={productHref(p.id)} className="block overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] card-interactive">
                      <div className="relative aspect-[3/4] bg-[var(--muted)]">
                        <Image src={p.images[0]} alt={p.nameFa} fill className="object-cover" sizes="(max-width: 640px) 50vw, 25vw" />
                      </div>
                      <div className="p-3">
                        <h4 className="line-clamp-2 text-sm font-semibold">{p.nameFa}</h4>
                        <p className="mt-1 text-sm font-medium">{p.variants && new Set(p.variants.map((v) => v.price)).size > 1 ? "از " : ""}{formatPrice(p.price)}</p>
                        {unavailableLabel(p) ? <p className="mt-1 text-xs text-red-600">{unavailableLabel(p)}</p> : <p className="mt-1 text-xs text-[var(--success)]">موجود</p>}
                        <p className="mt-1 text-[11px] text-[var(--secondary)]">{explanation}</p>
                        <p className="mt-1 text-[11px] text-[var(--secondary)]" data-size-status={size.status}>
                          {size.status === "verified" && <span className="font-medium text-[var(--success)]">تأییدشده با جدول سایز · </span>}
                          {size.status === "estimated" && <span className="font-medium">تقریبی · </span>}
                          {size.note}
                          {size.variantColor && size.size && <> (مورد موجود: {size.size} / {size.variantColor})</>}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {advice.categories.length > 0 && (
              <p className="mt-4 text-sm text-[var(--secondary)]">
                دسته‌های مرتبط:{" "}
                {advice.categories.slice(0, 4).map((c, i) => <span key={c}>{i > 0 && " · "}<Link href={`/search/?cat=${encodeURIComponent(c)}`} className="underline">{BUILTIN_CATEGORIES.find((b) => b.id === c)?.label ?? c}</Link></span>)}
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
