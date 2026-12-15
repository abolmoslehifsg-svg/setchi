export type LedgerEntryInput = {
  entryType: "payment_received" | "seller_payable" | "platform_commission" | "settlement_paid" | "refund";
  orderId?: string;
  sellerOrderId?: string;
  sellerId?: string;
  amount: number;
  currencyCode?: string;
  debitAccount: string;
  creditAccount: string;
  meta?: Record<string, unknown>;
};
export function entriesForPaidOrder(input: {
  orderId: string;
  grandTotal: number;
  shippingFee?: number;
  legs: { sellerOrderId: string; sellerId: string; sellerNet: number; commission: number }[];
}): LedgerEntryInput[] {
  const entries: LedgerEntryInput[] = [{
    entryType: "payment_received", orderId: input.orderId, amount: input.grandTotal,
    debitAccount: "gateway_clearing", creditAccount: "order_liability",
  }];
  const ship = input.shippingFee ?? 0;
  if (ship > 0) {
    entries.push({
      entryType: "payment_received",
      orderId: input.orderId,
      amount: ship,
      debitAccount: "order_liability",
      creditAccount: "shipping_payable",
      meta: { kind: "shipping" },
    });
  }
  for (const leg of input.legs) {
    entries.push({
      entryType: "seller_payable", orderId: input.orderId, sellerOrderId: leg.sellerOrderId,
      sellerId: leg.sellerId, amount: leg.sellerNet, debitAccount: "order_liability", creditAccount: "seller_payable",
    });
    entries.push({
      entryType: "platform_commission", orderId: input.orderId, sellerOrderId: leg.sellerOrderId,
      sellerId: leg.sellerId, amount: leg.commission, debitAccount: "order_liability", creditAccount: "platform_revenue",
    });
  }
  return entries;
}
