/**
 * Style Advisor — rule-based recommendation engine (pure, no I/O, no AI service).
 *
 * Output is SUGGESTIONS: every text is phrased as an option ("می‌توانی…", "اگر دوست داری…"). There is no rule that says a body
 * should hide, change or "fix" anything; measurements are used only to hint at a size to look at first, never to judge proportions.
 * Products come only from the list passed in (the live storefront catalog), so nothing can be invented.
 */
import type { LiveProduct } from "@/data/products";
import { isOrderable } from "@/data/products";
import type { ColorPreference, FashionStyle, FitPreference } from "@/types";
import { sizeKindOf, sizeMatches, type SizeKind } from "@/lib/sizes";
import type { StyleProfile } from "./profile";

export type Tip = { id: string; title: string; text: string };
export type ColorCombo = { id: string; colors: ColorPreference[]; labelFa: string; noteFa: string };
export type SizeHint = { kind: SizeKind; size: string; basis: string };
export type ProductPick = { product: LiveProduct; score: number; reasons: string[]; sizeNote: "match" | "unknown" | "no-match" };
export type Advice = {
  fitTips: Tip[];
  styleTips: Tip[];
  proportionTips: Tip[];
  colorCombos: ColorCombo[];
  categories: string[];
  sizeHints: SizeHint[];
  picks: ProductPick[];
  /** how many catalog products were considered (orderable ones only) */
  considered: number;
};

export const COLOR_LABEL: Record<ColorPreference, string> = {
  black: "سیاه", white: "سفید", gray: "خاکستری", beige: "بژ", navy: "سرمه‌ای", olive: "زیتونی", brown: "قهوه‌ای", earth: "خاکی", colorful: "رنگی",
};
/** Product colour names (catalog uses English words) that satisfy a colour id. */
export const PRODUCT_COLORS: Record<ColorPreference, string[]> = {
  black: ["black"], white: ["white"], gray: ["gray", "grey", "charcoal"], beige: ["beige", "khaki", "cream"], navy: ["navy"], olive: ["olive"],
  brown: ["brown", "beige"], earth: ["olive", "beige", "brown", "khaki"], colorful: [],
};

const PAIRS: Record<ColorPreference, ColorPreference[]> = {
  black: ["white", "gray", "olive"], white: ["black", "navy", "beige"], gray: ["black", "navy", "white"], beige: ["brown", "white", "olive"],
  navy: ["white", "gray", "beige"], olive: ["black", "beige", "white"], brown: ["beige", "white", "olive"], earth: ["black", "white", "navy"], colorful: ["black", "white", "gray"],
};
const NEUTRAL_START: ColorPreference[][] = [["black", "white"], ["gray", "navy"], ["beige", "olive"]];

const STYLE_FA: Record<FashionStyle, { title: string; text: string; categories: string[] }> = {
  streetwear: { title: "استریت‌ویر", text: "لایه‌بندی با هودی یا کاپشن روی تی‌شرت، شلوار کارگو و اسنیکرز؛ یک تکه‌ی شاخص کافی است.", categories: ["hoodie", "cargo-pants", "sneakers", "jacket"] },
  casual: { title: "کژوال", text: "تی‌شرت و شلوار راحت با یک لایه‌ی سبک؛ ترکیب‌های آسان و همه‌روزه.", categories: ["oversized-tshirt", "hoodie", "sneakers", "cargo-pants"] },
  sporty: { title: "اسپرتی", text: "هودی و شلوار راحت با اسنیکرز؛ پارچه‌های نرم و حرکت آسان.", categories: ["hoodie", "sneakers", "cargo-pants", "oversized-tshirt"] },
  minimalist: { title: "مینیمال", text: "رنگ‌های کم، برش‌های ساده و بدون شلوغی؛ یک اکسسوری کوچک برای جزئیات.", categories: ["oversized-tshirt", "jacket", "accessories", "cargo-pants"] },
  modern: { title: "مدرن", text: "برش‌های تمیز با یک لایه‌ی ساختاریافته مثل کاپشن؛ ترکیب ساده ولی امروزی.", categories: ["jacket", "cargo-pants", "sneakers", "accessories"] },
  "smart-casual": { title: "اسمارت‌کژوال", text: "کاپشن یا لایه‌ی مرتب روی تی‌شرت ساده، شلوار راسته و کفش تمیز.", categories: ["jacket", "cargo-pants", "sneakers", "accessories"] },
};
const DEFAULT_CATEGORIES = ["oversized-tshirt", "hoodie", "cargo-pants", "sneakers", "jacket"];

const FIT_TIPS: Record<FitPreference, Tip> = {
  oversized: { id: "fit-oversized", title: "برش گشاد و اورسایز", text: "تی‌شرت و هودی با شانه‌ی افتاده یا بدنه‌ی گشاد را امتحان کن. اگر دوست داشتی تعادل بصری بیشتر باشد، پایین‌تنه را راسته یا کمی گشاد انتخاب کن؛ جدا از این، هر ترکیبی که راحتی‌ات را بیشتر می‌کند درست است." },
  regular: { id: "fit-regular", title: "برش معمولی (ریگولار)", text: "برش‌های راسته و معمولی انتخابی همه‌کاره‌اند؛ می‌توانی یک تکه‌ی گشادتر (مثل هودی) را برای تنوع اضافه کنی." },
  slim: { id: "fit-slim", title: "برش جمع‌وجور (اسلیم)", text: "برش‌های نزدیک‌تر به بدن را امتحان کن و اگر لایه‌بندی می‌کنی، لایه‌ی رویی را کمی گشادتر بگیر تا حرکت راحت باشد." },
};
const FIT_NONE: Tip = { id: "fit-open", title: "برش را آزمایش کن", text: "هنوز ترجیحی برای برش نگفتی؛ می‌توانی یک تکه‌ی گشاد و یک تکه‌ی راسته را کنار هم امتحان کنی و ببینی کدام راحت‌تر است." };

/** Height-based ideas about proportion. Purely optional ideas for balancing lengths — never a requirement. */
function proportionTips(heightCm: number | undefined, fit: FitPreference | undefined): Tip[] {
  const tips: Tip[] = [];
  if (heightCm === undefined) {
    tips.push({ id: "prop-general", title: "تناسب طول‌ها", text: "اگر قدت را وارد کنی، ایده‌های دقیق‌تری درباره‌ی طول بالاتنه و پایین‌تنه می‌دهیم؛ این کار اختیاری است." });
    return tips;
  }
  if (heightCm < 165) {
    tips.push({ id: "prop-short", title: "طول بالاتنه", text: "اگر دوست داری پاها کشیده‌تر دیده شوند، می‌توانی بالاتنه‌های کوتاه‌تر یا تا کمر را امتحان کنی؛ اگر هم بالاتنه‌ی بلندتر را دوست داری، آن هم کاملاً جواب می‌دهد." });
    tips.push({ id: "prop-short-bottom", title: "پایین‌تنه", text: "رنگ هم‌خانواده برای بالا و پایین یک خط تمیز می‌سازد؛ ولی ترکیب رنگی متضاد هم انتخاب سلیقه‌ای است." });
  } else if (heightCm <= 180) {
    tips.push({ id: "prop-mid", title: "انعطاف در برش‌ها", text: "با این قد تقریباً همه‌ی برش‌ها در دسترس‌اند؛ می‌توانی بین بالاتنه‌ی کوتاه، متوسط و بلند بازی کنی و طول مورد علاقه‌ات را پیدا کنی." });
  } else {
    tips.push({ id: "prop-tall", title: "لایه‌بندی بلند", text: "بالاتنه‌های بلند، کاپشن‌های دراز و لایه‌بندی روی هم معمولاً خوب می‌نشینند؛ اگر طول آستین یا پاچه برایت کوتاه است، برش‌های گشادتر یا پاچه‌ی بلندتر را بررسی کن." });
  }
  if (fit === "oversized") tips.push({ id: "prop-oversized", title: "اورسایز و طول", text: "در لباس‌های اورسایز، طول و عرض هر دو بزرگ‌تر می‌شود؛ جدول سایز محصول را نگاه کن تا طول نهایی را از قبل بدانی." });
  return tips;
}

export function colorCombos(colors: ColorPreference[]): ColorCombo[] {
  const base = colors.filter((c) => c !== "colorful");
  const list: ColorPreference[][] = base.length ? base.slice(0, 3).flatMap((c) => PAIRS[c].slice(0, 2).map((p) => [c, p])) : NEUTRAL_START;
  const seen = new Set<string>();
  const out: ColorCombo[] = [];
  for (const pair of list) {
    const key = [...pair].sort().join("+");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: key, colors: pair, labelFa: pair.map((c) => COLOR_LABEL[c]).join(" + "),
      noteFa: base.length ? `با «${COLOR_LABEL[pair[0]]}» که انتخاب کردی خوب هماهنگ می‌شود.` : "ترکیب پایه و آسان برای شروع.",
    });
    if (out.length >= 4) break;
  }
  if (colors.includes("colorful")) out.push({ id: "accent", colors: ["colorful"], labelFa: "یک تکه‌ی رنگی + پایه‌ی خنثی", noteFa: "یک تکه‌ی رنگی را روی پایه‌ی سیاه، سفید یا خاکستری بگذار." });
  return out;
}

/** Size to look at FIRST. Approximate, brand-dependent; the product's own size chart always wins. */
export function sizeHints(p: StyleProfile): SizeHint[] {
  const out: SizeHint[] = [];
  const { chestCm, waistCm } = p.measurements;
  if (chestCm !== undefined) {
    const size = chestCm < 88 ? "S" : chestCm < 96 ? "S" : chestCm < 104 ? "M" : chestCm < 112 ? "L" : chestCm < 120 ? "XL" : "XXL";
    out.push({ kind: "top", size, basis: "دور سینه" });
  }
  if (waistCm !== undefined) {
    const inch = waistCm / 2.54;
    const sizes = [28, 30, 32, 34, 36, 38];
    const best = sizes.reduce((a, b) => (Math.abs(b - inch) < Math.abs(a - inch) ? b : a));
    out.push({ kind: "bottom", size: String(best), basis: "دور کمر" });
  }
  return out;
}

/** Categories to look at, most relevant first (style order, then defaults). */
export function recommendedCategories(p: StyleProfile): string[] {
  const out: string[] = [];
  for (const s of p.styles) for (const c of STYLE_FA[s].categories) if (!out.includes(c)) out.push(c);
  if (!out.length) return [...DEFAULT_CATEGORIES];
  return out;
}

const norm = (s: string) => s.toLowerCase();
const colorHit = (productColors: string[], wanted: ColorPreference[]) =>
  productColors.some((pc) => wanted.some((w) => PRODUCT_COLORS[w].some((n) => norm(pc).includes(n))));

/** Sizes really on sale: for database products only variants with stock, otherwise the product's size list. */
function sellableSizes(p: LiveProduct): string[] {
  if (p.variants) return [...new Set(p.variants.filter((v) => v.available > 0).map((v) => v.size))];
  return p.sizes;
}

export function matchProducts(profile: StyleProfile, products: readonly LiveProduct[], limit = 8): { picks: ProductPick[]; considered: number } {
  const available = products.filter((p) => isOrderable(p) && (!p.variants || p.variants.some((v) => v.available > 0)));
  const cats = recommendedCategories(profile);
  const hints = sizeHints(profile);
  const wantedColors = [...new Set([...profile.colors, ...colorCombos(profile.colors).flatMap((c) => c.colors)])].filter((c) => c !== "colorful");
  const picks: ProductPick[] = [];
  for (const p of available) {
    const catIndex = cats.indexOf(p.category);
    if (catIndex < 0) continue;
    let score = 40 - Math.min(catIndex, 8) * 3;
    const reasons: string[] = [];
    const style = profile.styles.find((s) => STYLE_FA[s].categories.includes(p.category));
    if (style) reasons.push(`هم‌راستا با «${STYLE_FA[style].title}»`);
    if (profile.colors.length && colorHit(p.colors, profile.colors.filter((c) => c !== "colorful"))) { score += 25; reasons.push("رنگ مورد علاقه‌ات را دارد"); }
    else if (wantedColors.length && colorHit(p.colors, wantedColors)) { score += 10; reasons.push("رنگش با ترکیب‌های پیشنهادی هماهنگ است"); }
    if (profile.fit && (p.fit === profile.fit || p.tags.includes(profile.fit))) { score += 15; reasons.push("برشش با ترجیحت می‌خواند"); }
    let sizeNote: ProductPick["sizeNote"] = "unknown";
    const kind = sizeKindOf(p.category, p.sizes);
    const hint = kind && hints.find((h) => h.kind === kind);
    if (hint) {
      if (sizeMatches(hint.size, sellableSizes(p), kind)) { sizeNote = "match"; score += 10; reasons.push(`سایز ${hint.size} موجود است`); }
      else sizeNote = "no-match";
    }
    picks.push({ product: p, score, reasons, sizeNote });
  }
  picks.sort((a, b) => b.score - a.score || a.product.id.localeCompare(b.product.id));
  return { picks: picks.slice(0, limit), considered: available.length };
}

export function buildAdvice(profile: StyleProfile, products: readonly LiveProduct[]): Advice {
  const { picks, considered } = matchProducts(profile, products);
  return {
    fitTips: [profile.fit ? FIT_TIPS[profile.fit] : FIT_NONE],
    styleTips: (profile.styles.length ? profile.styles : (["casual"] as FashionStyle[])).map((s) => ({ id: `style-${s}`, title: STYLE_FA[s].title, text: STYLE_FA[s].text })),
    proportionTips: proportionTips(profile.heightCm, profile.fit),
    colorCombos: colorCombos(profile.colors),
    categories: recommendedCategories(profile),
    sizeHints: sizeHints(profile),
    picks,
    considered,
  };
}
