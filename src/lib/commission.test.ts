import { describe, expect, it } from "vitest";
import { splitCartBySeller, sumOrderTotals, type DraftLine } from "./marketplace/checkout";
import { buildSellerOrderDrafts, parentOrderTotals } from "@/modules/orders/split";

const line = (o: Partial<DraftLine> & Pick<DraftLine, "sellerId" | "unitPrice" | "quantity">): DraftLine => ({
  variantId: "v", titleFa: "x", size: "M", color: "b", ...o,
});

describe("commission + shipping engine", () => {
  it("matches the SQL create_order test numbers exactly (cross-engine parity)", () => {
    const b = splitCartBySeller([
      line({ sellerId: "A", unitPrice: 1_234_567, quantity: 2, commissionPct: 12.5, shippingFeePerSeller: 500_000 }),
      line({ sellerId: "A", unitPrice: 2_000_001, quantity: 1, commissionPct: 12.5, shippingFeePerSeller: 500_000 }),
      line({ sellerId: "B", unitPrice: 999_999, quantity: 3, commissionPct: 8, shippingFeePerSeller: 500_000 }),
    ]);
    const a = b.find((x) => x.sellerId === "A")!;
    expect(a.itemsSubtotal).toBe(4_469_135);
    expect(a.commissionAmount).toBe(308_642 + 250_000);
    expect(a.sellerNet).toBe(4_469_135 - 558_642);
    expect(b.find((x) => x.sellerId === "B")!.commissionAmount).toBe(Math.round(2_999_997 * 0.08));
    const t = sumOrderTotals(b);
    expect(t.subtotal).toBe(4_469_135 + 2_999_997);
    expect(t.shipping_total).toBe(1_000_000); // once per seller, not per line
    expect(t.grand_total).toBe(t.subtotal + 1_000_000);
  });
  it("charges shipping once per seller even with many lines; omitted fee means 0", () => {
    const [a] = splitCartBySeller([
      line({ sellerId: "A", unitPrice: 10, quantity: 1, shippingFeePerSeller: 7 }),
      line({ sellerId: "A", unitPrice: 10, quantity: 1, shippingFeePerSeller: 7 }),
      line({ sellerId: "A", unitPrice: 10, quantity: 1 }),
    ]);
    expect(a.shippingFee).toBe(7);
    expect(splitCartBySeller([line({ sellerId: "Z", unitPrice: 10, quantity: 1 })])[0].shippingFee).toBe(0);
  });
  it("refuses inconsistent shipping fees for one seller instead of silently using the first", () => {
    expect(() =>
      splitCartBySeller([
        line({ sellerId: "A", unitPrice: 10, quantity: 1, shippingFeePerSeller: 7 }),
        line({ sellerId: "A", unitPrice: 10, quantity: 1, shippingFeePerSeller: 9 }),
      ])
    ).toThrow(/different shipping fees/);
  });
  it("rounds per line, is deterministic, clamps rates, and never lets shipping reduce seller net", () => {
    const lines = [
      line({ sellerId: "A", unitPrice: 333, quantity: 1, commissionPct: 10 }), // 33.3 -> 33
      line({ sellerId: "A", unitPrice: 335, quantity: 1, commissionPct: 10 }), // 33.5 -> 34
      line({ sellerId: "A", unitPrice: 100, quantity: 1, commissionPct: 250 }), // clamped to 100
    ];
    const one = splitCartBySeller(lines)[0];
    expect(one.commissionAmount).toBe(33 + 34 + 100);
    expect(splitCartBySeller(lines)).toEqual(splitCartBySeller(lines));
    expect(splitCartBySeller([{ ...lines[0], shippingFeePerSeller: 999 }])[0].sellerNet).toBe(333 - 33);
  });
  it("rejects unsafe quantities and overflowing totals", () => {
    expect(() => splitCartBySeller([line({ sellerId: "A", unitPrice: 1, quantity: 0 })])).toThrow();
    expect(() => splitCartBySeller([line({ sellerId: "A", unitPrice: 1, quantity: 1.5 })])).toThrow();
    expect(() => splitCartBySeller([line({ sellerId: "A", unitPrice: Number.MAX_SAFE_INTEGER, quantity: 2 })])).toThrow();
    expect(() => splitCartBySeller([line({ sellerId: "A", unitPrice: -5, quantity: 1 })])).toThrow();
  });
  it("buildSellerOrderDrafts delegates to the same engine (no divergence)", () => {
    const input = [
      { sellerId: "A", variantId: "1", categoryKey: "hoodie", quantity: 2, unitPrice: 333_333, titleFa: "x", size: "M", color: "b", shippingFeeForSellerLeg: 40_000 },
      { sellerId: "A", variantId: "2", categoryKey: "sneakers", quantity: 1, unitPrice: 777_777, titleFa: "y", size: "42", color: "w", shippingFeeForSellerLeg: 40_000 },
      { sellerId: "B", variantId: "3", categoryKey: "accessories", quantity: 3, unitPrice: 55_555, titleFa: "z", size: "FREE", color: "-", shippingFeeForSellerLeg: 25_000 },
      { sellerId: "B", variantId: "4", commissionOverridePct: 5, quantity: 1, unitPrice: 1_001, titleFa: "w", size: "FREE", color: "-", shippingFeeForSellerLeg: 25_000 },
    ];
    const drafts = buildSellerOrderDrafts(input);
    const engine = splitCartBySeller(
      input.map((l) => ({ ...l, shippingFeePerSeller: l.shippingFeeForSellerLeg, commissionPct: l.commissionOverridePct ?? (l.categoryKey === "hoodie" ? 12 : l.categoryKey === "sneakers" ? 8 : l.categoryKey === "accessories" ? 15 : 12) }))
    );
    for (const d of drafts) {
      const e = engine.find((x) => x.sellerId === d.sellerId)!;
      expect(d.itemsSubtotal).toBe(e.itemsSubtotal);
      expect(d.commissionAmount).toBe(e.commissionAmount);
      expect(d.shippingFee).toBe(e.shippingFee);
      expect(d.lines.reduce((s, l) => s + l.commissionAmount, 0)).toBe(d.commissionAmount);
    }
    const totals = parentOrderTotals(drafts);
    expect(totals.shipping_total).toBe(65_000);
    expect(totals.grand_total).toBe(totals.subtotal + 65_000);
    expect(totals.sellers_payable + totals.commission_total).toBe(totals.subtotal);
  });
});
