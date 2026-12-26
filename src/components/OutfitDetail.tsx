"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "@/components/SafeImage";
import Link from "next/link";
import { OutfitCard } from "@/components/OutfitCard";
import { OutfitComments } from "@/components/OutfitComments";
import { OutfitItems, type OutfitRow } from "@/components/outfit/OutfitItems";
import {
  FIT_LABEL_FA,
  OCCASION_LABEL_FA,
  getOutfitSeasons,
  seasonLabel,
} from "@/lib/outfit-meta";
import { getDemoProductById } from "@/lib/demo-products";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { BUDGET_LABEL_FA, budgetBandOf } from "@/lib/budget";
import {
  formatPrice,
  getOutfitTotalPrice,
} from "@/data/products";
import {
  getOutfitByIdLive,
  loadOutfits,
  OUTFITS_UPDATED_EVENT,
} from "@/lib/outfits-storage";
import { getAlternatives, liveOutfitTotal } from "@/lib/outfit-swap";
import { summarizeOutfit, wardrobeMatchCount } from "@/lib/outfit-availability";
import { loadItemsAsync } from "@/lib/wardrobe/storage";
import type { WardrobeItem } from "@/lib/wardrobe/types";
import {
  isLookSaved,
  toggleSaveLook,
  toggleSaveLookRemote,
  isLooksRemote,
  refreshSavedLooks,
  COLLECTIONS_EVENT,
} from "@/lib/collections";
import type { Outfit } from "@/types";

function styleLabel(style: string): string {
  const map: Record<string, string> = {
    streetwear: "استریت‌ویر",
    casual: "کژوال",
    sporty: "اسپرتی",
    minimalist: "مینیمال",
    modern: "مدرن",
  };
  return map[style] || style;
}

export function OutfitDetail({ id }: { id: string }) {
  const [outfit, setOutfit] = useState<Outfit | undefined>(undefined);
  const [related, setRelated] = useState<Outfit[]>([]);
  const [ready, setReady] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeIdx, setActiveIdx] = useState<number>(-1);
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [saved, setSaved] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");

  useEffect(() => {
    const sync = () => {
      const o = getOutfitByIdLive(id);
      setOutfit(o);
      if (o) {
        setSelectedIds(o.items.map((i) => i.productId));
        const all = loadOutfits();
        setRelated(
          all
            .filter(
              (x) => x.id !== o.id && x.style.some((s) => o.style.includes(s))
            )
            .slice(0, 4)
        );
      } else {
        setRelated([]);
      }
      setReady(true);
    };
    sync();
    window.addEventListener(OUTFITS_UPDATED_EVENT, sync);
    return () => window.removeEventListener(OUTFITS_UPDATED_EVENT, sync);
  }, [id]);

  useEffect(() => {
    if (!outfit) return;
    const check = () =>
      setSaved(isLookSaved(outfit.id, selectedIds.length ? selectedIds : undefined));
    check();
    if (isLooksRemote()) void refreshSavedLooks();
    window.addEventListener(COLLECTIONS_EVENT, check);
    return () => window.removeEventListener(COLLECTIONS_EVENT, check);
  }, [outfit, selectedIds]);

  // Local wardrobe (this browser only). Used for category-level hints; never sent anywhere.
  useEffect(() => {
    let alive = true;
    loadItemsAsync()
      .then((items) => alive && setWardrobe(items))
      .catch(() => alive && setWardrobe([]));
    return () => {
      alive = false;
    };
  }, []);

  const liveTotal = useMemo(() => {
    if (!selectedIds.length) return 0;
    const t = liveOutfitTotal(selectedIds);
    if (t > 0) return t;
    return outfit
      ? getOutfitTotalPrice(outfit.items.map((i) => i.productId)) ||
          outfit.estimatedPrice
      : 0;
  }, [selectedIds, outfit]);

  const catalogEstimate = outfit?.estimatedPrice ?? 0;
  const priceMismatch =
    catalogEstimate > 0 &&
    liveTotal > 0 &&
    Math.abs(catalogEstimate - liveTotal) / catalogEstimate > 0.08;

  if (!outfit) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <p className="text-[var(--secondary)]">
          {ready ? "استایل پیدا نشد." : "در حال بارگذاری..."}
        </p>
        {ready && (
          <Link
            href="/outfits/"
            className="mt-6 inline-block rounded-full border border-[var(--border)] px-7 py-3 text-sm font-medium hover:bg-[var(--muted)] transition-colors"
          >
            بازگشت به گالری
          </Link>
        )}
      </div>
    );
  }

  const lineItems = outfit.items.map((item, idx) => {
    const pid = selectedIds[idx] || item.productId;
    const product = getDemoProductById(pid);
    return { ...item, productId: pid, product, idx };
  });

  const rows: OutfitRow[] = lineItems.map((r) => ({
    idx: r.idx,
    role: r.role,
    productId: r.productId,
    product: r.product,
  }));
  const summary = summarizeOutfit(rows);
  const activeRow = activeIdx >= 0 ? lineItems[activeIdx] : undefined;
  const alts = activeRow && !isSupabaseConfigured() ? getAlternatives(activeRow.productId, activeRow.role, 6) : [];
  // Only show wardrobe hints when the wardrobe actually has pieces; otherwise stay neutral.
  const wardrobeCounts: Record<number, number> | null = wardrobe.length
    ? Object.fromEntries(lineItems.map((r) => [r.idx, wardrobeMatchCount(r.role, wardrobe)]))
    : null;

  const onSave = async () => {
    setSaveMsg("");
    if (isLooksRemote()) {
      const r = await toggleSaveLookRemote({ outfit, productIds: selectedIds, totalPrice: liveTotal });
      if (!r.ok) return setSaveMsg(r.error);
      return setSaved(r.saved);
    }
    const res = toggleSaveLook({
      outfit,
      productIds: selectedIds,
      totalPrice: liveTotal,
    });
    setSaved(res.saved);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <div className="relative aspect-[4/5] max-h-[75vh] w-full overflow-hidden rounded-3xl bg-[var(--muted)] sm:aspect-[3/4] sm:max-h-none">
            <Image
              src={outfit.image}
              alt={outfit.titleFa}
              fill
              className="object-cover"
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
            />
            {activeRow?.product && (
              <div
                className="absolute bottom-3 right-3 left-3 flex items-center gap-3 rounded-2xl bg-[var(--card)]/95 p-2.5 shadow-sm"
                role="status"
              >
                <span className="relative h-12 w-10 shrink-0 overflow-hidden rounded-lg bg-[var(--muted)]">
                  <Image src={activeRow.product.images[0]} alt="" fill className="object-cover" sizes="40px" />
                </span>
                <span className="min-w-0 text-xs">
                  <span className="block text-[var(--secondary)]">قلم انتخاب‌شده</span>
                  <span className="block truncate font-semibold">{activeRow.product.nameFa}</span>
                </span>
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="flex flex-wrap gap-2 mb-4">
            {outfit.occasion.slice(0, 3).map((oc) => (
              <span
                key={oc}
                className="rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] px-3 py-1 text-xs font-medium"
              >
                {OCCASION_LABEL_FA[oc] || oc}
              </span>
            ))}
            {getOutfitSeasons(outfit)
              .slice(0, 2)
              .map((s) => (
                <span
                  key={s}
                  className="rounded-full bg-[var(--muted)] px-3 py-1 text-xs font-medium"
                >
                  {seasonLabel(s)}
                </span>
              ))}
            <span className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-medium">
              {BUDGET_LABEL_FA[budgetBandOf(liveTotal || catalogEstimate)]}
            </span>
            {outfit.fit && (
              <span className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-medium">
                {FIT_LABEL_FA[outfit.fit]}
              </span>
            )}
            {outfit.style.map((s) => (
              <span
                key={s}
                className="rounded-full bg-[var(--muted)] px-3 py-1 text-xs font-medium"
              >
                {styleLabel(s)}
              </span>
            ))}
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">{outfit.titleFa}</h1>
          <p className="mt-2 text-lg text-[var(--secondary)]">{outfit.title}</p>
          <p className="mt-6 text-[var(--secondary)] leading-relaxed">{outfit.descriptionFa}</p>

          <div className="mt-8 p-5 rounded-xl bg-[var(--muted)]">
            <h3 className="font-semibold mb-2">چرا این ترکیب کار می‌کند؟</h3>
            <p className="text-sm text-[var(--secondary)] leading-relaxed">{outfit.whyItWorksFa}</p>
          </div>

          <section className="mt-8" aria-labelledby="outfit-items-title">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 id="outfit-items-title" className="text-lg font-bold">
                اجزای ست <span className="text-sm font-normal text-[var(--secondary)]">({summary.count} تکه)</span>
              </h2>
              <span className="text-xs text-[var(--secondary)]">روی هر تکه بزن تا جزئیات و جایگزین ببینی</span>
            </div>
            <OutfitItems
              rows={rows}
              selectedIdx={activeIdx}
              onSelect={(i) => setActiveIdx((cur) => (cur === i ? -1 : i))}
              wardrobeCounts={wardrobeCounts}
              alternatives={alts}
              onSwap={(i, pid) => {
                setSelectedIds((prev) => {
                  const next = [...prev];
                  next[i] = pid;
                  return next;
                });
                setActiveIdx(-1);
              }}
            />
            {!wardrobeCounts && (
              <p className="mt-3 text-xs text-[var(--secondary)]">
                کمدت را بساز تا ببینی از این ست چه تکه‌هایی را از قبل داری.{" "}
                <Link href="/wardrobe/" className="text-link">رفتن به کمد</Link>
              </p>
            )}
            {wardrobeCounts && (
              <p className="mt-3 text-xs text-[var(--secondary)]">
                «در کمد من» یعنی در کمدت تکه‌ای از همین دسته داری؛ این‌که دقیقاً همین محصول را داری یا نه، ثبت نمی‌شود.
              </p>
            )}
          </section>

          <div className="mt-8 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-sm text-[var(--secondary)]">قیمت کل ست ({summary.count} تکه)</p>
                <p className="mt-1 text-2xl font-bold">
                  {summary.total > 0 ? formatPrice(summary.total) : "—"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onSave}
                  aria-pressed={saved}
                  className={`btn px-5 py-3 text-sm ${saved ? "btn-primary" : "btn-ghost"}`}
                >
                  {saved ? "ذخیره شد ✓" : "ذخیره در کالکشن"}
                </button>
                <Link href="/style-assistant/" className="btn btn-cta px-6 py-3 text-sm">
                  ساخت استایل مشابه
                </Link>
              </div>
              {saveMsg && <p role="alert" className="mt-2 text-xs text-red-600">{saveMsg}</p>}
            </div>
            {(summary.unavailableCount > 0 || summary.missingCount > 0) && (
              <p className="mt-3 rounded-xl bg-[var(--muted)] p-3 text-xs leading-relaxed" role="status">
                {summary.unavailableCount > 0 && (
                  <>
                    {summary.unavailableCount} تکه از این ست الان ناموجود است. جمع بالا همه‌ی تکه‌ها را شامل می‌شود؛
                    جمع تکه‌های موجود: <strong>{formatPrice(summary.availableTotal)}</strong> ({summary.availableCount} تکه).{" "}
                  </>
                )}
                {summary.missingCount > 0 && (
                  <>اطلاعات {summary.missingCount} تکه در دسترس نیست و در جمع نیامده است.</>
                )}
              </p>
            )}
            {priceMismatch && (
              <p className="mt-2 text-[11px]" style={{ color: "var(--warning, #8A4B16)" }}>
                تخمین قبلی کاتالوگ: {formatPrice(catalogEstimate)} — قیمت زنده از محصولات به‌روز است
              </p>
            )}
            <p className="mt-3 text-xs text-[var(--secondary)]">
              برای خرید، هر تکه را از صفحه‌ی محصولش با سایز و رنگ دلخواه به سبد اضافه کن.
            </p>
          </div>

          <p className="mt-4 text-[11px] text-[var(--secondary)]">
            <Link href="/collections/" className="text-link">مشاهده کالکشن من</Link>
            {" · "}
            <Link href="/wardrobe/" className="text-link">ساخت از کمد</Link>
          </p>
        </div>
      </div>

      <OutfitComments outfitId={outfit.id} />

      {related.length > 0 && (
        <section className="mt-16 lg:mt-24">
          <h2 className="text-2xl font-bold mb-8">استایل‌های مشابه</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {related.map((o) => (
              <OutfitCard key={o.id} outfit={o} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
