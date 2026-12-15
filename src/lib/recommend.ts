import { outfits } from "@/data/outfits";
import { getProductById, getOutfitTotalPrice } from "@/data/products";
import { budgetRange } from "@/lib/budget";
import { sizeKindOf, sizeMatches } from "@/lib/sizes";
import { Outfit, UserPreferences, RecommendationResult } from "@/types";

/** A price slightly outside the chosen band still earns partial credit. */
const NEAR_BUDGET_TOLERANCE = 0.25;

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

  const [minB, maxB] = budgetRange(prefs.budget);
  const totalPrice = getOutfitTotalPrice(outfit.items.map((i) => i.productId)) || outfit.estimatedPrice;
  if (totalPrice >= minB && totalPrice < maxB) score += 18;
  else if (totalPrice >= minB * (1 - NEAR_BUDGET_TOLERANCE) && totalPrice < maxB * (1 + NEAR_BUDGET_TOLERANCE)) {
    score += 6;
  }

  if (prefs.fit && outfit.fit === prefs.fit) score += 12;
  else if (prefs.fit && outfit.tags?.includes(prefs.fit)) score += 8;

  if (prefs.preferredItems?.length) {
    const roles = outfit.items.map((i) => getProductById(i.productId)?.category).filter(Boolean);
    score += prefs.preferredItems.filter((p) => roles.includes(p as never)).length * 6;
  }
  // sizes: { top?, bottom?, shoes? } — compared only with products of the same size kind
  let sizeHits = 0;
  for (const it of outfit.items) {
    const prod = getProductById(it.productId);
    const kind = prod && sizeKindOf(prod.category, prod.sizes);
    if (prod && kind && sizeMatches(prefs.sizes?.[kind], prod.sizes, kind)) sizeHits += 1;
  }
  score += sizeHits * 6;
  if (prefs.ageRange) {
    const age = prefs.ageRange;
    // Form bands: 18-22, 23-27, 28-32, 33-35 (+ legacy labels)
    if (age.startsWith("18") || age === "18-22") {
      if (outfit.style.some((s) => s === "streetwear" || s === "sporty" || s === "casual")) score += 4;
    } else if (age.startsWith("23") || age === "23-27" || age.startsWith("25")) {
      if (outfit.style.some((s) => s === "casual" || s === "modern" || s === "streetwear")) score += 4;
    } else if (age.startsWith("28") || age === "28-32") {
      if (outfit.style.some((s) => s === "modern" || s === "minimalist" || s === "casual")) score += 4;
    } else if (age.startsWith("33") || age.includes("35") || age.includes("34")) {
      if (outfit.style.some((s) => s === "minimalist" || s === "modern")) score += 4;
    }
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
