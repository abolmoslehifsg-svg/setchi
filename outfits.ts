/**
 * Style Advisor — compatibility between items (pure): pairs a top with a bottom (and optionally shoes) from products that are
 * ALREADY real, in stock and matched to the user. A pair is judged on colour harmony and volume balance only when the catalog data
 * supports the claim; unknown fit or colour is never guessed.
 */
import type { LiveProduct } from "@/data/products";
import { sizeKindOf } from "@/lib/sizes";
import { COLOR_LABEL, colorsHarmonize, productColorIds } from "./colors";
import { productFit } from "./sizing";

export type OutfitCandidate = { product: LiveProduct; score: number };
export type OutfitSuggestion = { top: LiveProduct; bottom: LiveProduct; shoes?: LiveProduct; score: number; reasons: string[] };

export function buildOutfits(cands: readonly OutfitCandidate[], limit = 3): OutfitSuggestion[] {
  const kindOf = (p: LiveProduct) => sizeKindOf(p.category, p.sizes);
  const tops = cands.filter((c) => kindOf(c.product) === "top");
  const bottoms = cands.filter((c) => kindOf(c.product) === "bottom");
  const shoes = cands.filter((c) => kindOf(c.product) === "shoes").sort((a, b) => b.score - a.score)[0];
  const all: OutfitSuggestion[] = [];
  for (const t of tops) {
    for (const b of bottoms) {
      let score = (t.score + b.score) / 2;
      const reasons: string[] = [];
      const tc = productColorIds(t.product.colors), bc = productColorIds(b.product.colors);
      if (colorsHarmonize(tc, bc)) {
        score += 10;
        const shared = tc.find((c) => bc.includes(c));
        reasons.push(shared ? `رنگ‌ها هم‌خانواده‌اند (${COLOR_LABEL[shared]})` : "رنگ‌ها با هم هماهنگ‌اند");
      }
      const tf = productFit(t.product), bf = productFit(b.product);
      if (tf && bf) {
        if ((tf === "oversized") !== (bf === "oversized")) { score += 8; reasons.push("یک تکه‌ی گشاد و یک تکه‌ی راسته؛ حجم متعادل می‌شود"); }
        else if (tf === "oversized" && bf === "oversized") reasons.push("هر دو تکه گشادند؛ ظاهر راحت و استریت (اگر حجم کمتر می‌خواهی، یکی را راسته‌تر انتخاب کن)");
        else reasons.push("هر دو تکه نزدیک‌تر به بدن‌اند");
      }
      if (!reasons.length) reasons.push("هر دو تکه با انتخاب‌های تو می‌خواند");
      all.push({ top: t.product, bottom: b.product, shoes: shoes?.product, score, reasons });
    }
  }
  all.sort((a, b) => b.score - a.score || (a.top.id + a.bottom.id).localeCompare(b.top.id + b.bottom.id));
  const out: OutfitSuggestion[] = [];
  const usedTops = new Set<string>(), usedBottoms = new Set<string>();
  for (const o of all) {
    if (usedTops.has(o.top.id) || usedBottoms.has(o.bottom.id)) continue;
    usedTops.add(o.top.id); usedBottoms.add(o.bottom.id);
    out.push(o);
    if (out.length >= limit) break;
  }
  return out;
}
