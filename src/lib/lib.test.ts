import { describe, expect, it } from "vitest";
import { budgetBandOf, inBudgetBand } from "./budget";
import { hashPassword, isHashed, verifyPassword } from "./auth/password";
import { parseIntLoose, toLatinDigits } from "./numbers";
import { safeHref, safeMediaSrc } from "./safe-url";
import { parseSizes } from "./sizes";
import { parseList } from "./text-list";
import { splitCartBySeller, sumOrderTotals } from "./marketplace/checkout";
import { entriesForPaidOrder } from "@/modules/payments/ledger";

describe("numbers / lists / sizes", () => {
  it("converts Persian and Arabic digits", () => {
    expect(toLatinDigits("۱۲۳٤٥")).toBe("12345");
    expect(parseIntLoose("۸٫۹۰۰ تومان")).toBe(8900);
    expect(parseIntLoose("abc", 7)).toBe(7);
    expect(parseIntLoose("0", 7)).toBe(0);
  });
  it("parses lists without duplicates", () => {
    expect(parseList("Black, Olive، Black\nسفید")).toEqual(["Black", "Olive", "سفید"]);
  });
  it("expands numeric size ranges", () => {
    expect(parseSizes("39-41, m")).toEqual(["39", "40", "41", "M"]);
  });
});

describe("safe-url", () => {
  it("blocks script-capable links", () => {
    expect(safeHref("javascript:alert(1)")).toBe("#");
    expect(safeHref(" JaVa\nScript:alert(1)")).toBe("#");
    expect(safeHref("//evil.example")).toBe("#");
    expect(safeHref("data:text/html,<script>")).toBe("#");
  });
  it("keeps normal links", () => {
    expect(safeHref("/wardrobe/")).toBe("/wardrobe/");
    expect(safeHref("https://t.me/x")).toBe("https://t.me/x");
    expect(safeHref("mailto:a@b.c")).toBe("mailto:a@b.c");
  });
  it("restricts media sources", () => {
    expect(safeMediaSrc("javascript:alert(1)")).toBe("");
    expect(safeMediaSrc("data:text/html;base64,AAAA")).toBe("");
    expect(safeMediaSrc("data:image/jpeg;base64,AAAA")).toBe("data:image/jpeg;base64,AAAA");
    expect(safeMediaSrc("https://x.y/a.png")).toBe("https://x.y/a.png");
  });
});

describe("budget bands", () => {
  it("uses half-open bands", () => {
    expect(budgetBandOf(4_999_999)).toBe("budget");
    expect(budgetBandOf(5_000_000)).toBe("mid");
    expect(budgetBandOf(8_000_000)).toBe("premium");
    expect(inBudgetBand(7_999_999, "mid")).toBe(true);
    expect(inBudgetBand(8_000_000, "mid")).toBe(false);
  });
});

describe("password hashing", () => {
  it("hashes, verifies and accepts legacy plaintext", async () => {
    const h = await hashPassword("secret1");
    expect(isHashed(h)).toBe(true);
    expect(h).not.toContain("secret1");
    expect(await verifyPassword("secret1", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
    expect(await verifyPassword("legacy", "legacy")).toBe(true);
    expect(await verifyPassword("", "")).toBe(false);
  });
});

describe("checkout + ledger", () => {
  it("keeps the ledger balanced (shipping is not seller money)", () => {
    const buckets = splitCartBySeller([
      { sellerId: "a", variantId: "v1", quantity: 2, unitPrice: 500_000, titleFa: "x", size: "M", color: "b", shippingFeePerSeller: 60_000, commissionPct: 10 },
      { sellerId: "b", variantId: "v2", quantity: 1, unitPrice: 300_000, titleFa: "y", size: "L", color: "b", shippingFeePerSeller: 40_000, commissionPct: 12 },
    ]);
    const totals = sumOrderTotals(buckets);
    const entries = entriesForPaidOrder({
      orderId: "o",
      grandTotal: totals.grand_total,
      shippingFee: totals.shipping_total,
      legs: buckets.map((b) => ({ sellerOrderId: b.sellerId, sellerId: b.sellerId, sellerNet: b.sellerNet, commission: b.commissionAmount })),
    });
    const credited = entries.filter((e) => e.debitAccount === "order_liability").reduce((s, e) => s + e.amount, 0);
    expect(credited).toBe(totals.grand_total); // everything paid in is accounted for exactly once
  });
});
