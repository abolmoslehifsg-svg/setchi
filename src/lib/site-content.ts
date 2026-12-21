"use client";

import { applyFonts } from "@/lib/fonts";
import { emit, readJson, writeJson } from "@/lib/storage";

export type HomeStep = { num: string; title: string; desc: string };
export type HomeCategory = {
  id: string;
  title: string;
  desc: string;
  image: string;
  href: string;
};

export type SiteContent = {
  brandName: string;
  brandNameFa: string;

  heroEyebrow: string;
  heroTitleLine1: string;
  heroTitleHighlight: string;
  heroTitleLine2: string;
  heroLead: string;
  heroImage: string;
  ctaPrimaryLabel: string;
  ctaPrimaryHref: string;
  ctaSecondaryLabel: string;
  ctaSecondaryHref: string;

  featuredTitle: string;
  featuredSubtitle: string;

  stepsTitle: string;
  stepsSubtitle: string;
  steps: HomeStep[];

  categoriesTitle: string;
  categoriesSubtitle: string;
  categories: HomeCategory[];

  popularTitle: string;
  popularSubtitle: string;

  aboutEyebrow: string;
  aboutTitle: string;
  aboutBody: string;
  aboutImage: string;
  aboutCtaLabel: string;
  aboutCtaHref: string;

  footerBlurb: string;
  footerTagline: string;
  telegramUrl: string;
  telegramLabel: string;
  /** Public contact details shown on /contact, /support, /collaborate. Empty = not shown. See src/lib/contact-settings.ts. */
  contactEmail: string;
  contactPhone: string;

  colorBackground: string;
  colorForeground: string;
  colorAccent: string;
  colorPrimary: string;

  bodyFontId: string;
  displayFontId: string;
};

export const SITE_CONTENT_KEY = "setchi_site_content_v2";
export const SITE_CONTENT_UPDATED_EVENT = "setchi-site-content-updated";

export const DEFAULT_SITE_CONTENT: SiteContent = {
  brandName: "SETCHI",
  brandNameFa: "ستچی",

  heroEyebrow: "SETCHI · ستچی",
  heroTitleLine1: "لباس‌هایی که داری،",
  heroTitleHighlight: "استایل‌هایی",
  heroTitleLine2: "که هنوز نساختی.",
  heroLead:
    "ستچی یک کمد هوشمند مردانه است؛ دستیار استایل و گالری استایل‌ها هم برای الهام گرفتن کنارش هستند.",
  /** Empty = the bundled illustration (public/home/hero-outfit.jpg). Admin may override with a URL or an upload. */
  heroImage: "",
  ctaPrimaryLabel: "شروع با کمد من",
  ctaPrimaryHref: "/wardrobe/",
  ctaSecondaryLabel: "دستیار استایل",
  ctaSecondaryHref: "/style-assistant/",

  featuredTitle: "استایل‌های منتخب",
  featuredSubtitle: "الهام از گالری — مکمل کمد هوشمند",

  stepsTitle: "ستچی چطور کار می‌کنه؟",
  stepsSubtitle: "مسیر واقعی استفاده از کمد هوشمند",
  steps: [
    {
      num: "۰۱",
      title: "لباس‌هایت را به کمد دیجیتال اضافه کن",
      desc: "هر لباسی که داری را با رنگ، دسته و فصل ثبت کن؛ کمدت همیشه همراهته.",
    },
    {
      num: "۰۲",
      title: "از لباس‌های موجودت ترکیب بساز",
      desc: "ستچی از همان لباس‌ها برای موقعیت و فصل انتخابی‌ات ترکیب‌های هماهنگ می‌سازد.",
    },
    {
      num: "۰۳",
      title: "کمبودها را ببین و محصول مناسب پیدا کن",
      desc: "اگر قطعه‌ای کم داری مشخص می‌شود؛ بعد می‌توانی از محصولات مرتبط یا گالری الهام بگیری.",
    },
  ],

  categoriesTitle: "دسته‌بندی استایل",
  categoriesSubtitle: "مسیرهای مختلف برای شروع",
  categories: [
    {
      id: "streetwear",
      title: "استریت‌ویر",
      desc: "جسارت و راحتی شهری",
      image: "https://images.unsplash.com/photo-1552374196-1ab2a1c593e8?w=600&q=80",
      href: "/outfits/",
    },
    {
      id: "minimalist",
      title: "مینیمال",
      desc: "سادگی با کیفیت بالا",
      image: "https://images.unsplash.com/photo-1490114538077-0a7f8cd48148?w=600&q=80",
      href: "/outfits/",
    },
    {
      id: "sporty",
      title: "اسپرتی",
      desc: "انرژی و حرکت",
      image: "https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=600&q=80",
      href: "/outfits/",
    },
    {
      id: "casual",
      title: "کژوال",
      desc: "روزمره و همه‌کاره",
      image: "https://images.unsplash.com/photo-1487222477894-8943e31ef7b2?w=600&q=80",
      href: "/outfits/",
    },
  ],

  popularTitle: "ترکیب‌های محبوب",
  popularSubtitle: "از گالری — قیمت‌ها از مجموع اجزا",

  aboutEyebrow: "درباره ستچی",
  aboutTitle: "مد مردانه، ساده‌تر و هوشمندتر",
  aboutBody:
    "SETCHI کمک می‌کند از لباس‌هایی که داری بهتر استفاده کنی و ترکیب‌های کاربردی بسازی.",
  /** empty = the bundled local illustration (src/assets/about-store.svg); an admin may set a URL or upload */
  aboutImage: "",
  aboutCtaLabel: "شروع با کمد من",
  aboutCtaHref: "/wardrobe/",

  footerBlurb: "پلتفرم استایل‌دهی مردانه. استایلت رو پیدا کن، ترکیب کن و بدرخش.",
  footerTagline: "ساخته‌شده برای نسل جدید مد مردانه",
  telegramUrl: "https://t.me/tenmanogod",
  telegramLabel: "تلگرام @tenmanogod",
  // These two values were previously hardcoded in ContactMethods.tsx on the public contact page; kept as the defaults so
  // the public page does not change. Clear them in /admin/content (or here) to stop publishing them.
  contactEmail: "setchisupport@gmail.com",
  contactPhone: "09143692103",

  colorBackground: "",
  colorForeground: "",
  colorAccent: "",
  colorPrimary: "",

  bodyFontId: "vazirmatn",
  displayFontId: "fraunces",
};

const LEGACY_SITE_CONTENT_KEY = "setchi_site_content_v1";

export function loadSiteContent(): SiteContent {
  const parsed = readJson<Partial<SiteContent> | null>(
    SITE_CONTENT_KEY,
    readJson<Partial<SiteContent> | null>(LEGACY_SITE_CONTENT_KEY, null)
  );
  if (!parsed || typeof parsed !== "object") return DEFAULT_SITE_CONTENT;
  return {
    ...DEFAULT_SITE_CONTENT,
    ...parsed,
    steps: parsed.steps?.length ? parsed.steps : DEFAULT_SITE_CONTENT.steps,
    categories: parsed.categories?.length ? parsed.categories : DEFAULT_SITE_CONTENT.categories,
  };
}

/** Returns false when the browser storage is full. */
export function saveSiteContent(content: SiteContent): boolean {
  const ok = writeJson(SITE_CONTENT_KEY, content);
  if (ok) emit(SITE_CONTENT_UPDATED_EVENT);
  return ok;
}

export function resetSiteContent() {
  saveSiteContent(DEFAULT_SITE_CONTENT);
  return DEFAULT_SITE_CONTENT;
}

export function applySiteTheme(c: SiteContent) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const map: [string, string][] = [
    ["--background", c.colorBackground],
    ["--foreground", c.colorForeground],
    ["--accent", c.colorAccent],
    ["--primary", c.colorPrimary],
  ];
  for (const [varName, val] of map) {
    if (val && val.trim()) root.style.setProperty(varName, val.trim());
    else root.style.removeProperty(varName);
  }
  applyFonts(c.bodyFontId || "vazirmatn", c.displayFontId || "fraunces");
}
