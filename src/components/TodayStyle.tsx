"use client";

import { BUDGET_LIMITS } from "@/lib/budget";
import { useMemo, useState } from "react";
import Link from "next/link";
import { OutfitCard } from "@/components/OutfitCard";
import { loadOutfits } from "@/lib/outfits-storage";
import { getCurrentSeason, SEASON_LABEL_FA, type Season } from "@/lib/season";
import { getOutfitSeasons, OCCASION_LABEL_FA } from "@/lib/outfit-meta";
import { getOutfitTotalPrice } from "@/data/products";
import type { Occasion, Outfit } from "@/types";
import { loadItems } from "@/lib/wardrobe/storage";
import { generateFromWardrobe, type GeneratedOutfit } from "@/lib/wardrobe/engine";
import type { WardrobePrefs } from "@/lib/wardrobe/types";

const OCCASIONS: Occasion[] = ["daily", "work", "university", "party", "casual-outings", "sport"];
const SEASONS: Season[] = ["spring", "summer", "fall", "winter"];
const OCC_TO_WARDROBE: Record<string, WardrobePrefs["occasion"]> = {
  daily: "everyday", work: "work", university: "school",
  party: "party", "casual-outings": "everyday", sport: "sports",
};

export function TodayStyle() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [occasion, setOccasion] = useState<Occasion | null>(null);
  const [season, setSeason] = useState<Season>(getCurrentSeason());
  const [useWardrobe, setUseWardrobe] = useState(false);

  // re-read when the user moves between steps (the wardrobe may have changed in the meantime)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const wardrobeCount = useMemo(() => loadItems().length, [step, useWardrobe]);

  const catalogPicks = useMemo(() => {
    if (!occasion || step !== 3 || useWardrobe) return [] as Outfit[];
    const all = loadOutfits();
    const scored = all
      .map((o) => {
        let score = 0;
        if (o.occasion.includes(occasion)) score += 40;
        if (getOutfitSeasons(o).includes(season)) score += 25;
        const price = getOutfitTotalPrice(o.items.map((i) => i.productId)) || o.estimatedPrice;
        if (price < BUDGET_LIMITS.premiumFrom) score += 8;
        return { o, score };
      })
      .filter((x) => x.score >= 30)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((x) => x.o);
    return scored.length ? scored : all.slice(0, 3);
  }, [occasion, season, step, useWardrobe]);

  const wardrobePicks = useMemo(() => {
    if (!occasion || step !== 3 || !useWardrobe) return [] as GeneratedOutfit[];
    const items = loadItems();
    if (items.length < 2) return [];
    const prefs: WardrobePrefs = {
      season,
      occasion: OCC_TO_WARDROBE[occasion] || "everyday",
      preferredColors: [],
      dislikedColors: [],
    };
    return generateFromWardrobe(items, prefs, 3);
  }, [occasion, season, step, useWardrobe]);

  return (
    <section id="today-style" className="border-y border-[var(--border)] bg-[var(--card)]" dir="rtl">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="mb-8">
          <p className="eyebrow mb-2">از کمد تا استایل</p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">استایل امروز من</h2>
          <p className="mt-2 text-sm text-[var(--secondary)] max-w-xl">
            اگر کمد را فعال کنی، ترکیب از لباس‌های واقعی تو ساخته می‌شود.
          </p>
        </div>

        {step === 1 && (
          <div className="flex flex-wrap gap-2">
            {OCCASIONS.map((oc) => (
              <button key={oc} type="button" onClick={() => { setOccasion(oc); setStep(2); }}
                className="rounded-full px-4 py-2.5 text-sm font-medium border border-[var(--border)] hover:bg-[var(--muted)]">
                {OCCASION_LABEL_FA[oc]}
              </button>
            ))}
          </div>
        )}

        {step === 2 && (
          <div>
            <div className="flex flex-wrap gap-2 mb-6">
              {SEASONS.map((s) => (
                <button key={s} type="button" onClick={() => setSeason(s)}
                  className={`rounded-full px-4 py-2.5 text-sm font-medium border ${
                    season === s ? "bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent" : "border-[var(--border)]"
                  }`}>{SEASON_LABEL_FA[s]}</button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm mb-4 cursor-pointer">
              <input type="checkbox" checked={useWardrobe} onChange={(e) => setUseWardrobe(e.target.checked)} />
              اولویت با لباس‌های کمد من {wardrobeCount > 0 && `(${wardrobeCount})`}
            </label>
            {useWardrobe && wardrobeCount < 2 && (
              <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mb-4">
                حداقل دو قطعه در کمد لازم است. <Link href="/wardrobe/" className="text-link">کمد</Link>
              </p>
            )}
            <div className="flex gap-3">
              <button type="button" onClick={() => setStep(1)} className="btn btn-ghost px-5 py-2.5 text-sm">بازگشت</button>
              <button type="button" onClick={() => setStep(3)} className="btn btn-cta px-6 py-2.5 text-sm">ببین چه بپوشم</button>
            </div>
          </div>
        )}

        {step === 3 && occasion && (
          <div>
            <p className="text-sm text-[var(--secondary)] mb-6">
              {OCCASION_LABEL_FA[occasion]} · {SEASON_LABEL_FA[season]} · {useWardrobe ? "از کمد واقعی" : "از گالری"}
            </p>
            {useWardrobe ? (
              wardrobePicks.length === 0 ? (
                <div className="rounded-2xl border border-dashed p-10 text-center">
                  <p className="mb-4 text-[var(--secondary)]">از کمد ترکیبی ساخته نشد.</p>
                  <Link href="/wardrobe/" className="btn btn-cta px-5 py-2.5 text-sm">تکمیل کمد</Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {wardrobePicks.map((g, i) => (
                    <div key={i} className="rounded-2xl border border-[var(--border)] p-4">
                      {i === 0 && <span className="text-[10px] font-bold text-[var(--accent-foreground)] bg-[var(--accent)] px-2 py-1 rounded-full">پیشنهاد اول</span>}
                      <p className="font-semibold text-sm mt-2 mb-2">{g.items.map((it) => it.name || it.category).join(" + ")}</p>
                      <ul className="text-xs text-[var(--secondary)] space-y-1 mb-2">
                        {g.items.map((it) => <li key={it.id}>{it.name || it.category} · {it.mainColor}</li>)}
                      </ul>
                      <p className="text-xs">{g.explanationFa}</p>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {catalogPicks.map((o, i) => (
                  <div key={o.id} className="relative">
                    {i === 0 && <span className="absolute top-3 right-3 z-10 rounded-full bg-[var(--accent)] text-[10px] font-bold px-2.5 py-1">پیشنهاد اول</span>}
                    <OutfitCard outfit={o} priority={i === 0} />
                  </div>
                ))}
              </div>
            )}
            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" onClick={() => setStep(2)} className="btn btn-ghost px-5 py-2.5 text-sm">تغییر</button>
              <Link href="/wardrobe/" className="btn btn-cta px-5 py-2.5 text-sm">کمد من</Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
