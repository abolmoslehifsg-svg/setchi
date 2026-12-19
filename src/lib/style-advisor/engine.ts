/**
 * Style Advisor — rule-based recommendation engine (pure, no I/O, no AI service).
 *
 * Output is SUGGESTIONS: every text is phrased as an option ("می‌توانی…", "اگر دوست داری…"). There is no rule that says a body
 * should hide, change or "fix" anything; measurements are used only to hint at a size to look at first, never to judge proportions.
 * Every collected measurement has a stated purpose (see `measurementNotes`). Sizes are "verified" only against the product's own chart; otherwise they are labelled approximate.
 * Colours: the user's liked colours and complementary ideas are kept apart; body measurements never influence colour.
 * Products come only from the list passed in (the live storefront catalog), so nothing can be invented.
 */
import type { LiveProduct } from "@/data/products";
import { isOrderable } from "@/data/products";
import type { ColorPreference, FashionStyle, FitPreference } from "@/types";
import type { SizeKind } from "@/lib/sizes";
import { COLOR_LABEL, PRODUCT_COLORS, colorAdvice, productColorIds, type ColorAdvice, type ColorCombo } from "./colors";
import { buildOutfits, type OutfitSuggestion } from "./outfits";
import { assessSize, estimateSizes, productFit, type ChartedProduct, type SizeAssessment } from "./sizing";
import type { StyleProfile } from "./profile";

export { COLOR_LABEL, PRODUCT_COLORS };
export type { ColorCombo };

export type Tip = { id: string; title: string; text: string };
export type SizeHint = { kind: SizeKind; size: string; basis: string; alternatives: string[]; approximate: true };
/** One collected measurement and what the advisor did with it. */
export type MeasurementNote = { field: "heightCm" | "chestCm" | "waistCm" | "hipsCm" | "shouldersCm" | "inseamCm"; label: string; value: number; usedFor: string };
export type ProductPick = {
  product: LiveProduct; score: number;
  /** distinct facts behind the pick (short phrases) */
  reasons: string[];
  /** the same facts composed into ONE hedged sentence */
  explanation: string;
  size: SizeAssessment;
  sizeNote: "match" | "unknown" | "no-match";
};
export type Advice = {
  fitTips: Tip[];
  styleTips: Tip[];
  proportionTips: Tip[];
  measurementNotes: MeasurementNote[];
  color: ColorAdvice;
  /** = color.complementary (kept for compatibility) */
  colorCombos: ColorCombo[];
  categories: string[];
  sizeHints: SizeHint[];
  picks: ProductPick[];
  outfits: OutfitSuggestion[];
  /** how many catalog products were considered (orderable ones only) */
  considered: number;
  /** orderable products left out because their own size chart says no in-stock size fits */
  excludedBySize: number;
};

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

const CM = (n: number) => `${n} سانتی‌متر`;
const LETTERS = ["S", "M", "L", "XL", "XXL"];

/** Purpose of every collected measurement, in plain words. Only measurements the user entered appear. */
export function measurementNotes(p: StyleProfile): MeasurementNote[] {
  const m = p.measurements;
  const out: MeasurementNote[] = [];
  const est = estimateSizes(m, p.fit);
  const top = est.find((e) => e.kind === "top"), bottom = est.find((e) => e.kind === "bottom");
  if (p.heightCm !== undefined) {
    const lo = Math.round(p.heightCm * 0.39), hi = Math.round(p.heightCm * 0.43);
    out.push({ field: "heightCm", label: "قد", value: p.heightCm, usedFor: `برای مقایسه‌ی طول لباس‌ها: طول یک تی‌شرت یا هودی راحت معمولاً حدود ${lo} تا ${hi} سانتی‌متر است (تقریبی)؛ اگر جدول سایز محصول طول را داده، با همین بازه بسنج. قد به‌تنهایی سایز را مشخص نمی‌کند.` });
  }
  if (m.chestCm !== undefined) {
    out.push({ field: "chestCm", label: "دور سینه", value: m.chestCm, usedFor: top ? `برای تخمین سایز بالاتنه (${top.size}${p.fit === "oversized" ? "، یا یک سایز بزرگ‌تر برای حالت اورسایز" : ""}) و مقایسه با دور سینه‌ی لباس در جدول سایز محصول.` : "برای مقایسه با جدول سایز بالاتنه." });
  }
  if (m.shouldersCm !== undefined) {
    const byShoulder = top && top.basis.includes("عرض شانه");
    const wide = top && top.alternatives.length > 0 && m.chestCm !== undefined && LETTERS.indexOf(top.alternatives[0]) > LETTERS.indexOf(top.size);
    out.push({ field: "shouldersCm", label: "عرض شانه", value: m.shouldersCm, usedFor: byShoulder
      ? `برای بررسی دوباره‌ی سایز بالاتنه${wide ? "؛ اگر عرض شانه یک سایز بزرگ‌تر از دور سینه می‌گوید، تی‌شرت و هودی با شانه‌ی افتاده یا برش گشاد می‌تواند راحت‌تر بنشیند" : ""}.` : "برای مقایسه با عرض شانه‌ی لباس در جدول سایز." });
  }
  if (m.waistCm !== undefined) {
    out.push({ field: "waistCm", label: "دور کمر", value: m.waistCm, usedFor: bottom ? `برای تخمین سایز شلوار (${bottom.size}) و مقایسه با دور کمر در جدول سایز.` : "برای مقایسه با جدول سایز شلوار." });
  }
  if (m.hipsCm !== undefined) {
    const differ = bottom && bottom.alternatives.length > 0;
    out.push({ field: "hipsCm", label: "دور باسن", value: m.hipsCm, usedFor: differ
      ? "برای سایز شلوار: شلوار باید با بزرگ‌ترین اندازه بخواند، پس سایز بزرگ‌تر اولویت دارد. اگر کمر و باسن دو سایز متفاوت می‌دهند، شلوار با کمر کشی یا برش راحت (مثل کارگو) را هم ببین."
      : "برای سایز شلوار و مقایسه با دور باسن در جدول سایز." });
  }
  if (m.inseamCm !== undefined) {
    const stack = m.inseamCm + 3;
    out.push({ field: "inseamCm", label: "طول داخل پا", value: m.inseamCm, usedFor: `برای انتخاب طول شلوار: برای پاچه‌ی تا مچ حدود ${CM(m.inseamCm)} و اگر پاچه روی کفش جمع شود حدود ${CM(stack)} یا بیشتر.${p.heightCm !== undefined ? ` با قد ${CM(p.heightCm)} این نسبت را هم برای انتخاب بالاتنه‌ی کوتاه‌تر یا بلندتر می‌شود در نظر گرفت.` : ""}` });
  }
  return out;
}

/** Optional ideas about balancing lengths and volume, built from the entered measurements. Never a requirement. */
function proportionTips(p: StyleProfile): Tip[] {
  const tips: Tip[] = [];
  const h = p.heightCm, m = p.measurements;
  if (h === undefined && m.inseamCm === undefined && m.shouldersCm === undefined) {
    return [{ id: "prop-general", title: "تناسب طول‌ها", text: "اگر قد، طول داخل پا یا عرض شانه را وارد کنی، ایده‌های دقیق‌تری درباره‌ی طول و حجم لباس می‌دهیم؛ این کار اختیاری است." }];
  }
  if (h !== undefined) {
    if (h < 165) tips.push({ id: "prop-short", title: "طول بالاتنه", text: "اگر دوست داری پاها کشیده‌تر دیده شوند، بالاتنه‌های کوتاه‌تر یا تا کمر را امتحان کن؛ بالاتنه‌ی بلندتر هم کاملاً یک انتخاب سلیقه‌ای است." });
    else if (h <= 180) tips.push({ id: "prop-mid", title: "انعطاف در برش‌ها", text: "با این قد تقریباً همه‌ی برش‌ها در دسترس‌اند؛ می‌توانی بین بالاتنه‌ی کوتاه، متوسط و بلند بازی کنی و طول مورد علاقه‌ات را پیدا کنی." });
    else tips.push({ id: "prop-tall", title: "لایه‌بندی بلند", text: "بالاتنه‌های بلند، کاپشن‌های دراز و لایه‌بندی معمولاً خوب می‌نشینند؛ اگر طول آستین یا پاچه برایت کوتاه است، برش‌های گشادتر یا پاچه‌ی بلندتر را بررسی کن." });
  }
  if (m.inseamCm !== undefined && h !== undefined) {
    const ratio = m.inseamCm / h;
    if (ratio >= 0.48) tips.push({ id: "prop-legs-long", title: "طول شلوار", text: "طول داخل پایت نسبت به قدت بلند است؛ پاچه‌ی بلندتر یا شلوار با پاچه‌ی جمع‌شده روی کفش می‌تواند خوب بنشیند، و بالاتنه‌ی بلندتر هم یک گزینه است." });
    else if (ratio <= 0.43) tips.push({ id: "prop-legs-short", title: "طول شلوار", text: "طول داخل پایت نسبت به قدت کوتاه‌تر است؛ شلوارهای پاچه‌ی کوتاه‌تر یا قابل‌جمع‌شدن راحت‌ترند، و بالاتنه‌ی کوتاه‌تر هم گزینه‌ای است." });
    else tips.push({ id: "prop-legs-mid", title: "طول شلوار", text: "نسبت طول پا به قد معمولی است؛ پاچه‌ی استاندارد یا کمی جمع‌شده هر دو جواب می‌دهد." });
  }
  if (m.shouldersCm !== undefined && m.chestCm !== undefined) {
    const t = estimateSizes(m, p.fit).find((e) => e.kind === "top");
    if (t && t.alternatives.length && LETTERS.indexOf(t.alternatives[0]) > LETTERS.indexOf(t.size)) tips.push({ id: "prop-shoulders", title: "شانه و بدنه", text: "عرض شانه‌ات یک سایز بزرگ‌تر از دور سینه می‌گوید؛ لباس با شانه‌ی افتاده یا برش گشاد جای بیشتری برای شانه می‌دهد، و سایز بالاتر هم ارزش بررسی دارد." });
  }
  const est = estimateSizes(m, p.fit);
  if (est.some((e) => e.kind === "top") && est.some((e) => e.kind === "bottom")) tips.push({ id: "prop-split", title: "سایز بالا و پایین", text: "طبیعی است که سایز بالاتنه و شلوار یکی نباشد؛ هر کدام را جدا و با جدول سایز همان محصول انتخاب کن." });
  if (p.fit === "oversized") tips.push({ id: "prop-oversized", title: "اورسایز و طول", text: "در لباس‌های اورسایز، طول و عرض هر دو بزرگ‌تر می‌شود؛ جدول سایز محصول را نگاه کن تا طول نهایی را از قبل بدانی." });
  return tips;
}

export function colorCombos(colors: ColorPreference[], styles: FashionStyle[] = []): ColorCombo[] {
  return colorAdvice(colors, styles).complementary;
}

/** Generic size to look at FIRST (no product chart). Approximate and brand-dependent; the product's own size chart always wins. */
export function sizeHints(p: StyleProfile): SizeHint[] {
  return estimateSizes(p.measurements, p.fit).map((e) => ({ kind: e.kind, size: e.size, basis: e.basis.join(" و "), alternatives: e.alternatives, approximate: true as const }));
}

/** Categories to look at, most relevant first (style order, then defaults). */
export function recommendedCategories(p: StyleProfile): string[] {
  const out: string[] = [];
  for (const s of p.styles) for (const c of STYLE_FA[s].categories) if (!out.includes(c)) out.push(c);
  if (!out.length) return [...DEFAULT_CATEGORIES];
  return out;
}

const FIT_WORD: Record<FitPreference, string> = { oversized: "برش آزاد", regular: "برش معمولی", slim: "برش جمع‌وجور" };
const liveSource = (p: LiveProduct): ChartedProduct => p;
const colorHit = (productColors: string[], wanted: ColorPreference[]) => productColorIds(productColors).some((id) => wanted.includes(id)) || productColors.some((pc) => wanted.some((w) => PRODUCT_COLORS[w].some((n) => pc.toLowerCase().includes(n))));

/** One hedged sentence made of DISTINCT facts (no repetition of the same idea). */
function explain(parts: { fit?: string; style?: string; color?: string; size?: string; length?: string }): string {
  const why = [parts.fit, parts.length, parts.size, parts.color].filter(Boolean) as string[];
  const target = parts.style ? `برای استایل «${parts.style}»` : "برای انتخاب‌های تو";
  if (!why.length) return `این محصول در دسته‌ی مرتبط با انتخاب‌هایت موجود است و می‌تواند نقطه‌ی شروع خوبی ${target} باشد.`;
  const joined = why.length === 1 ? why[0] : `${why.slice(0, -1).join("، ")} و ${why[why.length - 1]}`;
  return `این مدل به دلیل ${joined} می‌تواند گزینه‌ی مناسبی ${target} باشد.`;
}

function lengthPart(pick: SizeAssessment, heightCm: number | undefined): string | undefined {
  if (pick.status !== "verified" || pick.lengthCm === undefined || heightCm === undefined) return undefined;
  const r = pick.lengthCm / heightCm;
  return r < 0.36 ? "طول کوتاه‌تر از معمول (کراپ) نسبت به قدت" : r > 0.46 ? "طول بلندتر از معمول نسبت به قدت" : "تناسب طول بالاتنه با قدت";
}

export function matchProducts(profile: StyleProfile, products: readonly LiveProduct[], limit = 8): { picks: ProductPick[]; considered: number; excludedBySize: number; candidates: ProductPick[] } {
  const available = products.filter((p) => isOrderable(p) && (!p.variants || p.variants.some((v) => v.available > 0)));
  const cats = recommendedCategories(profile);
  const adv = colorAdvice(profile.colors, profile.styles);
  const liked = adv.liked;
  const wantedColors = [...new Set([...liked, ...adv.complementary.flatMap((c) => c.colors)])].filter((c) => c !== "colorful");
  const preferNames = liked.flatMap((c) => PRODUCT_COLORS[c]);
  const picks: ProductPick[] = [];
  let excludedBySize = 0;
  for (const p of available) {
    const catIndex = cats.indexOf(p.category);
    if (catIndex < 0) continue;
    const size = assessSize(liveSource(p), profile.measurements, profile.fit, preferNames, profile.heightCm);
    if (size.status === "no-fit") { excludedBySize++; continue; }
    let score = 40 - Math.min(catIndex, 8) * 3;
    const reasons: string[] = [];
    const parts: Parameters<typeof explain>[0] = {};
    const style = profile.styles.find((s) => STYLE_FA[s].categories.includes(p.category));
    if (style) { parts.style = STYLE_FA[style].title; reasons.push(`هم‌راستا با «${STYLE_FA[style].title}»`); }
    if (liked.length && colorHit(p.colors, liked)) { score += 25; reasons.push("رنگ مورد علاقه‌ات را دارد"); parts.color = "رنگ مورد علاقه‌اش"; }
    else if (wantedColors.length && colorHit(p.colors, wantedColors)) { score += 10; reasons.push("رنگش با ترکیب‌های پیشنهادی هماهنگ است"); parts.color = "رنگ هماهنگ با ترکیب‌های پیشنهادی"; }
    const pf = productFit(p);
    if (profile.fit && pf === profile.fit) { score += 15; reasons.push("برشش با ترجیحت می‌خواند"); parts.fit = `${FIT_WORD[pf]} که با ترجیح تو می‌خواند`; }
    else if (pf && !profile.fit) parts.fit = FIT_WORD[pf];
    if (size.status === "verified") { score += 15; reasons.push(`سایز ${size.size} طبق جدول سایز خودش هماهنگ است`); parts.size = "هماهنگی با جدول سایز خودش"; }
    else if (size.status === "estimated") { score += 5; reasons.push(`سایز ${size.size} (تقریبی) موجود است`); }
    const len = lengthPart(size, profile.heightCm);
    if (len) { parts.length = len; reasons.push(len); }
    picks.push({ product: p, score, reasons, explanation: explain(parts), size, sizeNote: size.status === "verified" || size.status === "estimated" ? "match" : size.unavailableEstimate ? "no-match" : "unknown" });
  }
  picks.sort((a, b) => b.score - a.score || a.product.id.localeCompare(b.product.id));
  return { picks: picks.slice(0, limit), considered: available.length, excludedBySize, candidates: picks };
}

export function buildAdvice(profile: StyleProfile, products: readonly LiveProduct[]): Advice {
  const { picks, considered, excludedBySize, candidates } = matchProducts(profile, products);
  const color = colorAdvice(profile.colors, profile.styles);
  return {
    fitTips: [profile.fit ? FIT_TIPS[profile.fit] : FIT_NONE],
    styleTips: (profile.styles.length ? profile.styles : (["casual"] as FashionStyle[])).map((s) => ({ id: `style-${s}`, title: STYLE_FA[s].title, text: STYLE_FA[s].text })),
    proportionTips: proportionTips(profile),
    measurementNotes: measurementNotes(profile),
    color,
    colorCombos: color.complementary,
    categories: recommendedCategories(profile),
    sizeHints: sizeHints(profile),
    picks,
    outfits: buildOutfits(candidates.slice(0, 24).map((c) => ({ product: c.product, score: c.score }))),
    considered,
    excludedBySize,
  };
}
