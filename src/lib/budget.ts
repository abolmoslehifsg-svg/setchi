import type { BudgetRange } from "@/types";

/** Single source of truth for the price bands (toman) used by filters, badges and recommendations. */
export const BUDGET_LIMITS = { midFrom: 5_000_000, premiumFrom: 8_000_000 } as const;

export const BUDGET_LABEL_FA: Record<BudgetRange, string> = {
  budget: "اقتصادی",
  mid: "متوسط",
  premium: "پریمیوم",
};

export function budgetBandOf(price: number): BudgetRange {
  if (price < BUDGET_LIMITS.midFrom) return "budget";
  if (price < BUDGET_LIMITS.premiumFrom) return "mid";
  return "premium";
}

/** Half-open range [from, to) of a band; `to` is Infinity for premium. */
export function budgetRange(band: BudgetRange): [number, number] {
  if (band === "budget") return [0, BUDGET_LIMITS.midFrom];
  if (band === "mid") return [BUDGET_LIMITS.midFrom, BUDGET_LIMITS.premiumFrom];
  return [BUDGET_LIMITS.premiumFrom, Infinity];
}

export function inBudgetBand(price: number, band: BudgetRange): boolean {
  const [from, to] = budgetRange(band);
  return price >= from && price < to;
}
