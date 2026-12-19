"use client";

import { safeHref } from "@/lib/safe-url";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { resolveHeroImage } from "@/lib/hero-image";
import {
  DEFAULT_SITE_CONTENT,
  loadSiteContent,
  SITE_CONTENT_UPDATED_EVENT,
  type SiteContent,
} from "@/lib/site-content";
import { useCustomerSession } from "@/lib/customer-auth";
import { WardrobeToOutfit } from "@/components/home/HeroShowcase";

/** Bundled default hero photo (public/home). A plain path, not a module import, so a missing file can never break typecheck. */
const HERO_FALLBACK = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/home/hero-outfit.jpg`;

export function HomeHero() {
  const [c, setC] = useState<SiteContent>(DEFAULT_SITE_CONTENT);
  const { user } = useCustomerSession();
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const configured = resolveHeroImage(c.heroImage);
  // empty / invalid / failed-to-load ⇒ the bundled local image, so the hero is never an empty box
  const heroSrc = configured && configured !== failedSrc ? configured : HERO_FALLBACK;

  useEffect(() => {
    const sync = () => setC(loadSiteContent());
    sync();
    window.addEventListener(SITE_CONTENT_UPDATED_EVENT, sync);
    return () => {
      window.removeEventListener(SITE_CONTENT_UPDATED_EVENT, sync);
    };
  }, []);

  return (
    <>
      {user && (
        <div className="bg-[var(--accent)] text-[var(--accent-foreground)] text-center text-sm py-2.5 px-4">
          خوش اومدی، <strong>{user.displayName || user.username}</strong> — آماده‌ای استایل جدید
          بسازی؟
        </div>
      )}
      <section className="hero relative overflow-hidden">
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 lg:gap-12 px-4 py-14 sm:px-6 sm:py-18 lg:grid-cols-[1fr_1.05fr] lg:px-8 lg:py-20">
          <div className="order-1 max-w-xl">
            <p className="eyebrow mb-5 text-sm hero-enter hero-enter-d1">{c.heroEyebrow}</p>
            <h1 className="hero-title text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.25] tracking-tight hero-enter hero-enter-d2">
              {c.heroTitleLine1}
              <br className="hidden sm:block" />
              <mark className="hero-mark">{c.heroTitleHighlight}</mark> {c.heroTitleLine2}
            </h1>
            <p className="hero-lead mt-6 text-lg leading-relaxed hero-enter hero-enter-d3">
              {c.heroLead}
            </p>
            <p className="hero-mechanism mt-4 text-base leading-relaxed hero-enter hero-enter-d3">
              لباس‌های خودت را در کمد دیجیتال ثبت کن؛ ستچی از همان‌ها برایت ترکیب پیشنهاد می‌دهد.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4 hero-enter hero-enter-d4">
              <Link
                href={safeHref(c.ctaPrimaryHref || "/wardrobe/")}
                className="btn btn-cta px-8 py-3.5 text-base shadow-lg"
              >
                {c.ctaPrimaryLabel || "شروع با کمد من"}
              </Link>
              <a href="#today-style" className="hero-link text-sm font-medium">
                فقط استایل‌ها را ببینم ←
              </a>
            </div>
            <p className="mt-4 text-xs text-[var(--primary-foreground)]/70 hero-enter hero-enter-d5">
              کمد ← ترکیب ← تکمیل با خرید
              {!user && (
                <>
                  {" · "}قبلاً ثبت‌نام کرده‌ای؟ <Link href="/auth/login/" className="hero-link font-medium">ورود</Link>
                </>
              )}
            </p>
          </div>

          <div className="order-2 relative mx-auto w-full max-w-md lg:max-w-none hero-enter hero-enter-d2">
            <div className="relative mx-auto max-w-lg">
              <div className="hero-arch relative mr-auto aspect-[4/5] w-[52%] soft-float">
                <Image
                  src={heroSrc}
                  alt={c.brandNameFa || "استایل مردانه"}
                  fill
                  unoptimized
                  className="object-cover"
                  priority
                  sizes="(max-width: 1024px) 220px, 280px"
                  onError={() => configured && setFailedSrc(configured)}
                />
              </div>
              <div className="relative -mt-24 sm:-mt-28">
                <WardrobeToOutfit />
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
