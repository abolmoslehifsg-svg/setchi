import { MARKETPLACE } from "./config";
import type { SellerBucket } from "./types";

export type DraftLine = {
  sellerId: string;
  variantId: string;
  quantity: number;
  unitPrice: number;
  titleFa: string;
  size: string;
  color: string;
  shippingFeePerSeller?: number;
  commissionPct?: number;
};

export function splitCartBySeller(lines: DraftLine[]): SellerBucket[] {
  const map = new Map<string, DraftLine[]>();
  for (const line of lines) {
    const arr = map.get(line.sellerId) || [];
    arr.push(line);
    map.set(line.sellerId, arr);
  }
  const buckets: SellerBucket[] = [];
  for (const [sellerId, sellerLines] of map) {
    const itemsSubtotal = sellerLines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
    const shippingFee = sellerLines[0]?.shippingFeePerSeller ?? 0;
    const commissionPct = sellerLines[0]?.commissionPct ?? MARKETPLACE.defaultCommissionPct;
    const commissionAmount = Math.round((itemsSubtotal * commissionPct) / 100);
    const sellerNet = itemsSubtotal - commissionAmount + shippingFee;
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
  const subtotal = buckets.reduce((s, b) => s + b.itemsSubtotal, 0);
  const shipping_total = buckets.reduce((s, b) => s + b.shippingFee, 0);
  return {
    subtotal,
    shipping_total,
    discount_total: 0,
    grand_total: subtotal + shipping_total,
    commission_total: buckets.reduce((s, b) => s + b.commissionAmount, 0),
  };
}
