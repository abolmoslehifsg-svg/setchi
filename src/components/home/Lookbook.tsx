"use client";

import Link from "next/link";
import Image from "@/components/SafeImage";
import { formatPrice, getOutfitTotalPrice } from "@/data/products";
import { outfitHref } from "@/lib/outfits-storage";
import { getOutfitSeasons, seasonLabel } from "@/lib/outfit-meta";
import type { Outfit } from "@/types";

const STYLE_FA: Record<string, string> = {
  streetwear: "استریت‌ویر",
  casual: "کژوال",
  sporty: "اسپرتی",
  minimalist: "مینیمال",
  modern: "مدرن",
  "smart-casual": "اسمارت‌کژوال",
};

function outfitPrice(o: Outfit): number {
  return getOutfitTotalPrice(o.items.map((i) => i.productId)) || o.estimatedPrice;
}

function Meta({ outfit, light = false }: { outfit: Outfit; light?: boolean }) {
  const style = outfit.style[0];
  const season = getOutfitSeasons(outfit)[0];
  const chip = light
    ? "bg-white/20 text-white backdrop-blur-sm"
    : "bg-[var(--muted)] text-[var(--foreground)]";
  return (
    <div className="flex flex-wrap gap-1.5">
      {style && (
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${chip}`}>
          {STYLE_FA[style] ?? style}
        </span>
      )}
      {season && (
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${chip}`}>
          {seasonLabel(season)}
        </span>
      )}
      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${chip}`}>
        {outfit.items.length} تکه
      </span>
    </div>
  );
}

function LargeLook({ outfit }: { outfit: Outfit }) {
  const price = outfitPrice(outfit);
  return (
    <Link
      href={outfitHref(outfit.id)}
      prefetch={false}
      className="group relative block h-full min-h-[26rem] overflow-hidden rounded-3xl bg-[var(--muted)] lg:row-span-2"
    >
      <Image
        src={outfit.image}
        alt={outfit.titleFa}
        fill
        priority
        className="object-cover transition-transform duration-700 group-hover:scale-[1.03]"
        sizes="(max-width: 1024px) 100vw, 58vw"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-6 text-white sm:p-8">
        <Meta outfit={outfit} light />
        <h3 className="mt-3 text-2xl font-bold leading-snug sm:text-3xl">{outfit.titleFa}</h3>
        <p className="mt-2 line-clamp-2 max-w-md text-sm text-white/80">{outfit.descriptionFa}</p>
        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-sm font-medium">{price > 0 ? formatPrice(price) : ""}</span>
          <span className="rounded-full bg-[var(--cta)] px-4 py-2 text-sm font-semibold text-[var(--cta-foreground)]">
            مشاهده استایل ←
          </span>
        </div>
      </div>
    </Link>
  );
}

function SmallLook({ outfit }: { outfit: Outfit }) {
  const price = outfitPrice(outfit);
  return (
    <Link
      href={outfitHref(outfit.id)}
      prefetch={false}
      className="group flex overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--card)] card-interactive"
    >
      <span className="relative block w-2/5 shrink-0 bg-[var(--muted)]">
        <Image
          src={outfit.image}
          alt={outfit.titleFa}
          fill
          className="object-cover transition-transform duration-700 group-hover:scale-[1.04]"
          sizes="(max-width: 1024px) 40vw, 20vw"
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-4 sm:p-5">
        <span>
          <Meta outfit={outfit} />
          <span className="mt-3 block text-lg font-semibold leading-snug">{outfit.titleFa}</span>
          <span className="mt-1 line-clamp-2 block text-sm text-[var(--secondary)]">{outfit.descriptionFa}</span>
        </span>
        <span className="flex items-center justify-between gap-2 text-sm">
          <span className="font-medium">{price > 0 ? formatPrice(price) : ""}</span>
          <span className="font-medium text-[var(--primary)]">مشاهده استایل ←</span>
        </span>
      </span>
    </Link>
  );
}

/** Editorial grid: one large complete look and two smaller ones. Uses real outfit records only. */
export function LookbookGrid({ outfits }: { outfits: Outfit[] }) {
  const [lead, ...rest] = outfits;
  if (!lead) return null;
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:grid-rows-2">
      <div className="lg:col-span-7 lg:row-span-2">
        <LargeLook outfit={lead} />
      </div>
      {rest.slice(0, 2).map((o) => (
        <div key={o.id} className="lg:col-span-5">
          <SmallLook outfit={o} />
        </div>
      ))}
    </div>
  );
}
