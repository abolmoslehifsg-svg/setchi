"use client";

import { safeHref } from "@/lib/safe-url";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "@/components/SafeImage";
import { AboutImage } from "@/components/AboutImage";
import { OutfitCard } from "@/components/OutfitCard";
import { LookbookGrid } from "@/components/home/Lookbook";
import { OutfitCarousel } from "@/components/home/OutfitCarousel";
import { Reveal } from "@/components/Reveal";
import { outfits } from "@/data/outfits";
import {
  DEFAULT_SITE_CONTENT,
  loadSiteContent,
  SITE_CONTENT_UPDATED_EVENT,
  type SiteContent,
} from "@/lib/site-content";
import { getDemoProductById } from "@/lib/demo-products";
import { loadOutfits, OUTFITS_UPDATED_EVENT } from "@/lib/outfits-storage";
import type { Outfit } from "@/types";

export function HomeSections() {
  const [c, setC] = useState<SiteContent>(DEFAULT_SITE_CONTENT);
  const [liveOutfits, setLiveOutfits] = useState<Outfit[]>(outfits);

  useEffect(() => {
    const sync = () => setC(loadSiteContent());
    const syncO = () => {
      try {
        setLiveOutfits(loadOutfits());
      } catch {
        setLiveOutfits(outfits);
      }
    };
    sync();
    syncO();
    window.addEventListener(SITE_CONTENT_UPDATED_EVENT, sync);
    window.addEventListener(OUTFITS_UPDATED_EVENT, syncO);
    return () => {
      window.removeEventListener(SITE_CONTENT_UPDATED_EVENT, sync);
      window.removeEventListener(OUTFITS_UPDATED_EVENT, syncO);
    };
  }, []);

  // Featured and popular must not repeat the same outfit.
  const featured = liveOutfits.slice(0, 3);
  const popular = liveOutfits.slice(3, 7);
  const carouselLooks = liveOutfits.slice(0, 5);

  return (
    <>
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
        <Reveal>
          <div className="flex items-end justify-between mb-10">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">{c.featuredTitle}</h2>
              <p className="mt-2 text-[var(--secondary)]">{c.featuredSubtitle}</p>
            </div>
            <Link href="/outfits/" className="hidden sm:inline text-sm font-medium text-link hover:underline">
              مشاهده همه ←
            </Link>
          </div>
        </Reveal>
        <Reveal>
          <LookbookGrid outfits={featured} />
        </Reveal>
      </section>

      {carouselLooks.some((o) => o.items.some((i) => getDemoProductById(i.productId))) && (
      <section className="section-alt" aria-labelledby="carousel-title">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <Reveal>
            <div className="mb-10">
              <h2 id="carousel-title" className="text-2xl sm:text-3xl font-bold tracking-tight">ببین یک ست از چه تکه‌هایی ساخته شده</h2>
              <p className="mt-2 text-[var(--secondary)]">قیمت هر تکه، موجودی و سایز را ببین و تکه‌های موجود را یکجا به سبد بینداز.</p>
            </div>
          </Reveal>
          <OutfitCarousel outfits={carouselLooks} />
        </div>
      </section>
      )}

      <section>
       <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
        <Reveal>
          <div className="mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">{c.categoriesTitle}</h2>
            <p className="mt-2 text-[var(--secondary)]">{c.categoriesSubtitle}</p>
          </div>
        </Reveal>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {(c.categories || []).map((cat, i) => (
            <Reveal key={cat.id} delay={i * 80}>
              <Link
                href={safeHref(cat.href || "/outfits/")}
                className="group relative block rounded-2xl overflow-hidden aspect-[4/5] hover-lift"
              >
                <Image
                  src={cat.image}
                  alt={cat.title}
                  fill
                  className="object-cover transition-transform duration-700 group-hover:scale-105"
                  sizes="(max-width: 640px) 100vw, 25vw"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                <div className="absolute bottom-0 right-0 left-0 p-5 text-white">
                  <h3 className="text-lg font-semibold">{cat.title}</h3>
                  <p className="text-sm text-white/70 mt-0.5">{cat.desc}</p>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
       </div>
      </section>

      {popular.length > 0 && (
      <section className="section-alt py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Reveal>
            <div className="mb-10">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">{c.popularTitle}</h2>
              <p className="mt-2 text-[var(--secondary)]">{c.popularSubtitle}</p>
            </div>
          </Reveal>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {popular.map((o, i) => (
              <Reveal key={o.id} delay={i * 70}>
                <OutfitCard outfit={o} />
              </Reveal>
            ))}
          </div>
        </div>
      </section>
      )}

      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <Reveal>
            <div className="relative aspect-[4/5] rounded-2xl overflow-hidden bg-[var(--muted)] hover-lift">
              <AboutImage src={c.aboutImage} alt={c.brandName || "درباره ستچی"} />
            </div>
          </Reveal>
          <Reveal delay={120}>
            <div>
              <p className="eyebrow mb-3">{c.aboutEyebrow}</p>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
                {c.aboutTitle}
              </h2>
              <p className="mt-6 text-[var(--secondary)] leading-relaxed text-lg">{c.aboutBody}</p>
              <Link
                href={safeHref(c.aboutCtaHref || "/wardrobe/")}
                className="btn btn-outline mt-8 inline-flex px-7 py-3"
              >
                {c.aboutCtaLabel}
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
