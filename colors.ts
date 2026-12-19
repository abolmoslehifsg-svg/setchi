/**
 * Style Advisor — colour logic (pure).
 *
 * Two separate ideas, never mixed:
 *  1. colours the user LIKES (exactly what they picked);
 *  2. colours that may COMPLEMENT those picks (or the chosen styles) by simple pairing rules.
 * Nothing here depends on body measurements, skin, hair or eye colour: that analysis does not exist in this version, and the UI says so.
 */
import type { ColorPreference, FashionStyle } from "@/types";

export const COLOR_LABEL: Record<ColorPreference, string> = {
  black: "سیاه", white: "سفید", gray: "خاکستری", beige: "بژ", navy: "سرمه‌ای", olive: "زیتونی", brown: "قهوه‌ای", earth: "خاکی", colorful: "رنگی",
};

/** Product colour names (the catalog uses English words) that satisfy a colour id. */
export const PRODUCT_COLORS: Record<ColorPreference, string[]> = {
  black: ["black"], white: ["white"], gray: ["gray", "grey", "charcoal"], beige: ["beige", "khaki", "cream"], navy: ["navy"], olive: ["olive"],
  brown: ["brown", "beige"], earth: ["olive", "beige", "brown", "khaki"], colorful: [],
};

export const PAIRS: Record<ColorPreference, ColorPreference[]> = {
  black: ["white", "gray", "olive"], white: ["black", "navy", "beige"], gray: ["black", "navy", "white"], beige: ["brown", "white", "olive"],
  navy: ["white", "gray", "beige"], olive: ["black", "beige", "white"], brown: ["beige", "white", "olive"], earth: ["black", "white", "navy"], colorful: ["black", "white", "gray"],
};
export const NEUTRALS: readonly ColorPreference[] = ["black", "white", "gray"];

/** Palettes that go naturally with a style (used only when the user picked no colours). */
const STYLE_PALETTE: Record<FashionStyle, ColorPreference[]> = {
  streetwear: ["black", "olive", "gray"], casual: ["navy", "gray", "white"], sporty: ["black", "gray", "navy"],
  minimalist: ["black", "white", "beige"], modern: ["black", "navy", "beige"], "smart-casual": ["navy", "beige", "white"],
};
const NEUTRAL_BASE: ColorPreference[] = ["black", "white", "gray"];

export type ColorCombo = { id: string; colors: ColorPreference[]; labelFa: string; noteFa: string };
export type ColorAdvice = {
  /** exactly the user's own picks */
  liked: ColorPreference[];
  /** pairing ideas; each says what it is based on */
  complementary: ColorCombo[];
  basis: "preferences" | "style" | "neutral";
  limitationFa: string;
};

export const COLOR_LIMITATION =
  "این پیشنهادها فقط بر اساس رنگ‌های انتخابی‌ات و قواعد ساده‌ی هماهنگی رنگ است. تحلیل رنگ پوست یا ظاهر انجام نمی‌شود و اندازه‌ی بدن هم در انتخاب رنگ نقشی ندارد؛ هر رنگی که دوست داری انتخاب درستی است.";

export function productColorIds(colors: readonly string[]): ColorPreference[] {
  const lower = colors.map((c) => c.toLowerCase());
  return (Object.keys(PRODUCT_COLORS) as ColorPreference[]).filter((id) => PRODUCT_COLORS[id].some((n) => lower.some((c) => c.includes(n))));
}

/** True when two colour sets go together: tonal (same colour), a neutral involved, or a listed pairing. */
export function colorsHarmonize(a: readonly ColorPreference[], b: readonly ColorPreference[]): boolean {
  if (!a.length || !b.length) return false;
  return a.some((x) => b.some((y) => x === y || NEUTRALS.includes(x) || NEUTRALS.includes(y) || PAIRS[x].includes(y)));
}

export function colorAdvice(colors: ColorPreference[], styles: FashionStyle[] = []): ColorAdvice {
  const liked: ColorPreference[] = colors.filter((c) => c !== "colorful");
  const basis: ColorAdvice["basis"] = liked.length ? "preferences" : styles.length ? "style" : "neutral";
  const seeds: ColorPreference[] = liked.length ? liked.slice(0, 3) : styles.length ? [...new Set(styles.flatMap((s) => STYLE_PALETTE[s]))].slice(0, 3) : NEUTRAL_BASE;
  const out: ColorCombo[] = [];
  const seen = new Set<string>();
  for (const seed of seeds) {
    for (const partner of PAIRS[seed].filter((p) => !liked.includes(p) || liked.length === 1).slice(0, 2)) {
      const key = [seed, partner].sort().join("+");
      if (seen.has(key) || partner === seed) continue;
      seen.add(key);
      out.push({
        id: key, colors: [seed, partner], labelFa: `${COLOR_LABEL[seed]} + ${COLOR_LABEL[partner]}`,
        noteFa: basis === "preferences" ? `«${COLOR_LABEL[partner]}» می‌تواند کنار «${COLOR_LABEL[seed]}» که خودت انتخاب کردی بنشیند.`
          : basis === "style" ? "پالت رایج این استایل؛ چون رنگی انتخاب نکرده‌ای فقط بر اساس استایل پیشنهاد شد." : "ترکیب پایه‌ی خنثی برای شروع؛ رنگ مورد علاقه‌ات را انتخاب کن تا شخصی‌تر شود.",
      });
      if (out.length >= 4) break;
    }
    if (out.length >= 4) break;
  }
  if (colors.includes("colorful")) out.push({ id: "accent", colors: ["colorful"], labelFa: "یک تکه‌ی رنگی + پایه‌ی خنثی", noteFa: "یک تکه‌ی رنگی را روی پایه‌ی سیاه، سفید یا خاکستری بگذار." });
  return { liked, complementary: out, basis, limitationFa: COLOR_LIMITATION };
}
