/**
 * Single commission engine entry point. The seller grouping, commission and shipping rules live in
 * `@/lib/marketplace/checkout` (mirrored by the SQL function `create_order`). `buildSellerOrderDrafts` is a thin
 * adapter for callers that think in categories: it resolves each line's rate, then delegates — no second engine.
 */
import { resolveCategoryRatePct } from "@/modules/commissions/calculate";
import { splitCartBySeller, type DraftLine } from "@/lib/marketplace/checkout";

export { splitCartBySeller, sumOrderTotals, type DraftLine } from "@/lib/marketplace/checkout";

export type OrderDraftLine = {
  sellerId: string;
  variantId: string;
  categoryKey?: string;
  commissionOverridePct?: number | null;
  quantity: number;
  unitPrice: number;
  titleFa: string;
  size: string;
  color: string;
  shippingFeeForSellerLeg?: number;
};

export type SellerOrderDraft = {
  sellerId: string;
  lines: {
    variantId: string;
    quantity: number;
    unitPrice: number;
    titleFa: string;
    size: string;
    color: string;
    commissionRatePct: number;
    commissionAmount: number;
    lineTotal: number;
  }[];
  itemsSubtotal: number;
  shippingFee: number;
  commissionAmount: number;
  sellerNetMerchandise: number;
};

export function buildSellerOrderDrafts(lines: OrderDraftLine[]): SellerOrderDraft[] {
  const rates = lines.map((l) => resolveCategoryRatePct(l.categoryKey, l.commissionOverridePct));
  const draft: DraftLine[] = lines.map((l, i) => ({
    sellerId: l.sellerId,
    variantId: l.variantId,
    quantity: l.quantity,
    unitPrice: l.unitPrice,
    titleFa: l.titleFa,
    size: l.size,
    color: l.color,
    shippingFeePerSeller: l.shippingFeeForSellerLeg,
    commissionPct: rates[i],
  }));
  const buckets = splitCartBySeller(draft);
  // per-line detail comes from the same rate + the same rounding the engine used
  return buckets.map((b) => {
    const idxs = lines.map((l, i) => (l.sellerId === b.sellerId ? i : -1)).filter((i) => i >= 0);
    return {
      sellerId: b.sellerId,
      lines: idxs.map((i) => {
        const lineTotal = lines[i].unitPrice * lines[i].quantity;
        return {
          variantId: lines[i].variantId,
          quantity: lines[i].quantity,
          unitPrice: lines[i].unitPrice,
          titleFa: lines[i].titleFa,
          size: lines[i].size,
          color: lines[i].color,
          commissionRatePct: rates[i],
          commissionAmount: Math.round((lineTotal * rates[i]) / 100),
          lineTotal,
        };
      }),
      itemsSubtotal: b.itemsSubtotal,
      shippingFee: b.shippingFee,
      commissionAmount: b.commissionAmount,
      sellerNetMerchandise: b.sellerNet,
    };
  });
}

export function parentOrderTotals(drafts: SellerOrderDraft[]) {
  const subtotal = drafts.reduce((s, d) => s + d.itemsSubtotal, 0);
  const shipping_total = drafts.reduce((s, d) => s + d.shippingFee, 0);
  return {
    subtotal,
    shipping_total,
    grand_total: subtotal + shipping_total,
    commission_total: drafts.reduce((s, d) => s + d.commissionAmount, 0),
    sellers_payable: drafts.reduce((s, d) => s + d.sellerNetMerchandise, 0),
  };
}
