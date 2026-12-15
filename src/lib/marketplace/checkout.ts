import { commissionAmount as commissionOf } from "@/modules/commissions/calculate";
import { sumMoney } from "@/lib/money";
import { MARKETPLACE } from "./config";
import type { SellerBucket } from "./types";

/** All money fields are IRR (rial) integers — see src/lib/money.ts. The browser never supplies these for a real order: `public.create_order` recomputes them. */
export type DraftLine = {
  sellerId: string;
  variantId: string;
  quantity: number;
  unitPrice: number;
  titleFa: string;
  size: string;
  color: string;
  /** Shipping is charged ONCE per seller shipment. Every line of one seller must carry the same value (or omit it). */
  shippingFeePerSeller?: number;
  commissionPct?: number;
};

/**
 * THE commission/shipping engine (the SQL function `create_order` mirrors it exactly):
 * - commission = round(lineTotal * rate / 100) per LINE, summed per seller; rate clamped to 0..100;
 * - shipping = one fee per seller; lines of the same seller that disagree on it are an error, never "first one wins";
 * - sellerNet = itemsSubtotal - commission (shipping is SETCHI logistics money, never seller payout);
 * - every sum is checked against the safe-integer range.
 */
export function splitCartBySeller(lines: DraftLine[]): SellerBucket[] {
  const map = new Map<string, DraftLine[]>();
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1) throw new RangeError(`invalid quantity: ${line.quantity}`);
    const arr = map.get(line.sellerId) || [];
    arr.push(line);
    map.set(line.sellerId, arr);
  }
  const buckets: SellerBucket[] = [];
  for (const [sellerId, sellerLines] of map) {
    const lineTotals = sellerLines.map((l) => sumMoney([l.unitPrice * l.quantity]));
    const itemsSubtotal = sumMoney(lineTotals);

    const fees = new Set(sellerLines.map((l) => l.shippingFeePerSeller).filter((f): f is number => f !== undefined));
    if (fees.size > 1) throw new Error(`seller ${sellerId}: lines carry different shipping fees (${[...fees].join(", ")})`);
    const shippingFee = fees.size ? sumMoney([[...fees][0]]) : 0;

    const commissionAmount = sumMoney(
      sellerLines.map((l, i) => commissionOf(lineTotals[i], l.commissionPct ?? MARKETPLACE.defaultCommissionPct))
    );
    const commissionPct =
      itemsSubtotal > 0
        ? Math.round((commissionAmount / itemsSubtotal) * 10000) / 100
        : MARKETPLACE.defaultCommissionPct;
    const sellerNet = itemsSubtotal - commissionAmount;
    buckets.push({
      sellerId,
      lines: sellerLines.map((l) => ({
        variantId: l.variantId,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        titleFa: l.titleFa,
        size: l.size,
        color: l.color,
      })),
      itemsSubtotal,
      shippingFee,
      commissionPct,
      commissionAmount,
      sellerNet,
    });
  }
  return buckets;
}

export function sumOrderTotals(buckets: SellerBucket[]) {
  const subtotal = sumMoney(buckets.map((b) => b.itemsSubtotal));
  const shipping_total = sumMoney(buckets.map((b) => b.shippingFee));
  return {
    subtotal,
    shipping_total,
    discount_total: 0,
    grand_total: sumMoney([subtotal, shipping_total]),
    commission_total: sumMoney(buckets.map((b) => b.commissionAmount)),
  };
}
