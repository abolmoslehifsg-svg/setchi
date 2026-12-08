import { MARKETPLACE } from "@/lib/marketplace/config";

export function commissionAmount(eligibleAmount: number, ratePct: number): number {
  if (eligibleAmount < 0) return 0;
  return Math.round((eligibleAmount * ratePct) / 100);
}

export function resolveCategoryRatePct(
  categoryKey: string | null | undefined,
  overridePct?: number | null
): number {
  if (overridePct != null && !Number.isNaN(overridePct)) return Number(overridePct);
  const key = (categoryKey || "default").toLowerCase();
  const sample = MARKETPLACE.sampleCategoryCommissionPct;
  return sample[key] ?? sample.default ?? 12;
}

export function splitSellerNet(eligibleAmount: number, ratePct: number) {
  const commission = commissionAmount(eligibleAmount, ratePct);
  return { commission, sellerShare: eligibleAmount - commission, ratePct };
}
