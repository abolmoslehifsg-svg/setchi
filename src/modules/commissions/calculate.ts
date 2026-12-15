import { MARKETPLACE } from "@/lib/marketplace/config";

function clampRate(ratePct: number): number {
  if (Number.isNaN(ratePct)) return MARKETPLACE.defaultCommissionPct;
  return Math.min(100, Math.max(0, ratePct));
}

export function commissionAmount(eligibleAmount: number, ratePct: number): number {
  if (eligibleAmount < 0) return 0;
  const rate = clampRate(ratePct);
  return Math.round((eligibleAmount * rate) / 100);
}

export function resolveCategoryRatePct(
  categoryKey: string | null | undefined,
  overridePct?: number | null
): number {
  if (overridePct != null && !Number.isNaN(overridePct)) return clampRate(Number(overridePct));
  const key = (categoryKey || "default").toLowerCase();
  const sample = MARKETPLACE.sampleCategoryCommissionPct;
  return clampRate(sample[key] ?? sample.default ?? MARKETPLACE.defaultCommissionPct);
}

export function splitSellerNet(eligibleAmount: number, ratePct: number) {
  const commission = commissionAmount(eligibleAmount, ratePct);
  return { commission, sellerShare: eligibleAmount - commission, ratePct: clampRate(ratePct) };
}
