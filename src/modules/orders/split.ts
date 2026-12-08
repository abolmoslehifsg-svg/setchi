import { resolveCategoryRatePct, splitSellerNet } from "@/modules/commissions/calculate";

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
  const bySeller = new Map<string, OrderDraftLine[]>();
  for (const line of lines) {
    const arr = bySeller.get(line.sellerId) || [];
    arr.push(line);
    bySeller.set(line.sellerId, arr);
  }
  const out: SellerOrderDraft[] = [];
  for (const [sellerId, sellerLines] of bySeller) {
    let itemsSubtotal = 0;
    let commissionAmount = 0;
    const mapped = sellerLines.map((l) => {
      const lineTotal = l.unitPrice * l.quantity;
      itemsSubtotal += lineTotal;
      const rate = resolveCategoryRatePct(l.categoryKey, l.commissionOverridePct);
      const split = splitSellerNet(lineTotal, rate);
      commissionAmount += split.commission;
      return {
        variantId: l.variantId,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        titleFa: l.titleFa,
        size: l.size,
        color: l.color,
        commissionRatePct: rate,
        commissionAmount: split.commission,
        lineTotal,
      };
    });
    const shippingFee = sellerLines[0]?.shippingFeeForSellerLeg ?? 0;
    out.push({
      sellerId,
      lines: mapped,
      itemsSubtotal,
      shippingFee,
      commissionAmount,
      sellerNetMerchandise: itemsSubtotal - commissionAmount,
    });
  }
  return out;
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
