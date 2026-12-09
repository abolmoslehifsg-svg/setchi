import { outfits } from "@/data/outfits";
import { getProductById, getOutfitTotalPrice } from "@/data/products";
import {
  Outfit,
  UserPreferences,
  RecommendationResult,
  BudgetRange,
} from "@/types";

/** هم‌تراز با فیلتر گالری outfits/page.tsx */
export const BUDGET_RANGES: Record<BudgetRange, [number, number]> = {
  budget: [0, 4_999_999],
  mid: [5_000_000, 7_999_999],
  premium: [8_000_000, 50_000_000],
};

function scoreOutfit(outfit: Outfit, prefs: UserPreferences): number {
  let score = 0;
  if (prefs.dislikedStyles?.length) {
    if (outfit.style.some((s) => prefs.dislikedStyles!.includes(s))) return 0;
  }
  score += prefs.styles.filter((s) => outfit.style.includes(s)).length * 28;
  score += prefs.occasion.filter((o) => outfit.occasion.includes(o)).length * 22;

  const colorMap: Record<string, string[]> = {
    black: ["Black"], white: ["White"], gray: ["Gray"],
    beige: ["Beige", "Khaki"], navy: ["Navy"], olive: ["Olive"],
    brown: ["Brown", "Beige"], earth: ["Olive", "Beige", "Brown", "Khaki"],
    colorful: ["Black", "White", "Gray", "Olive", "Beige"],
  };
  const preferred = prefs.colors.flatMap((c) => colorMap[c] || [c]);
  const colorHits = outfit.colors.filter((c) =>
    preferred.some((pc) => c.toLowerCase().includes(pc.toLowerCase()) || pc.toLowerCase().includes(c.toLowerCase()))
  ).length;
  score += colorHits * 12;

  const [minB, maxB] = BUDGET_RANGES[prefs.budget];
  const totalPrice = getOutfitTotalPrice(outfit.items.map((i) => i.productId)) || outfit.estimatedPrice;
  if (totalPrice >= minB && totalPrice <= maxB) score += 18;
  else if (totalPrice < minB * 1.25 && totalPrice > maxB * 0.75) score += 6;

  if (prefs.fit && outfit.fit === prefs.fit) score += 12;
  else if (prefs.fit && outfit.tags?.includes(prefs.fit)) score += 8;

  if (prefs.preferredItems?.length) {
    const roles = outfit.items.map((i) => getProductById(i.productId)?.category).filter(Boolean);
    score += prefs.preferredItems.filter((p) => roles.includes(p as never)).length * 6;
  }
  return Math.min(100, Math.round(score));
}

function buildExplanation(outfit: Outfit, prefs: UserPreferences, score: number) {
  const reasonsFa: string[] = [];
  if (prefs.styles.some((s) => outfit.style.includes(s))) reasonsFa.push("هم‌راستا با استایل انتخابی");
  if (prefs.occasion.some((o) => outfit.occasion.includes(o))) reasonsFa.push("مناسب موقعیت‌های انتخاب‌شده");
  reasonsFa.push(outfit.whyItWorksFa);
  const fa = reasonsFa.slice(0, 3).join(" · ") + (score >= 70 ? " · تطابق بالا با ترجیحات تو" : "");
  return { en: outfit.whyItWorks, fa };
}

function diversify(results: RecommendationResult[], limit: number) {
  const picked: RecommendationResult[] = [];
  const usedStyles = new Set<string>();
  const rest = [...results];
  while (picked.length < limit && rest.length) {
    const idx = rest.findIndex((r) => r.outfit.style.every((s) => !usedStyles.has(s)));
    const choose = idx >= 0 ? idx : 0;
    const [item] = rest.splice(choose, 1);
    picked.push(item);
    item.outfit.style.forEach((s) => usedStyles.add(s));
  }
  return picked;
}

export function generateRecommendations(prefs: UserPreferences, limit = 4): RecommendationResult[] {
  const ranked = outfits
    .map((outfit) => {
      const matchScore = scoreOutfit(outfit, prefs);
      const explanation = buildExplanation(outfit, prefs, matchScore);
      return { outfit, matchScore, explanation: explanation.en, explanationFa: explanation.fa };
    })
    .filter((r) => r.matchScore > 0)
    .sort((a, b) => b.matchScore - a.matchScore);
  return diversify(ranked, limit);
}

export function replaceOutfitItem(outfit: Outfit, role: string, newProductId: string): Outfit {
  const items = outfit.items.map((i) => (i.role === role ? { ...i, productId: newProductId } : i));
  const newPrice = getOutfitTotalPrice(items.map((i) => i.productId));
  return { ...outfit, items, estimatedPrice: newPrice };
}

export function getDefaultPreferences(): UserPreferences {
  return {
    gender: "male", ageRange: "18-25", styles: ["casual"],
    colors: ["black", "white"], sizes: {}, budget: "mid",
    occasion: ["daily"], preferredItems: [],
  };
}
