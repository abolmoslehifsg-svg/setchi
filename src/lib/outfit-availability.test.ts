import { describe, expect, it } from "vitest";
import { itemStatus, summarizeOutfit, wardrobeMatchCount } from "./outfit-availability";
import type { LiveProduct } from "@/data/products";

const base = {
  name: "x", description: "", descriptionFa: "", category: "hoodie", sizes: [], colors: [], images: [], tags: [],
};
const p = (over: Partial<LiveProduct> & { id: string; price: number }): LiveProduct =>
  ({ ...base, nameFa: over.id, ...over }) as LiveProduct;

describe("outfit availability", () => {
  it("classifies pieces from the real product record", () => {
    expect(itemStatus(undefined)).toBe("missing");
    expect(itemStatus(p({ id: "a", price: 1 }))).toBe("available");
    expect(itemStatus(p({ id: "b", price: 1, stock: 0 }))).toBe("unavailable");
    expect(itemStatus(p({ id: "c", price: 1, inStock: false }))).toBe("unavailable");
  });

  it("keeps unavailable pieces in the total but reports the available subtotal separately", () => {
    const s = summarizeOutfit([
      { role: "top", product: p({ id: "a", price: 100 }) },
      { role: "bottom", product: p({ id: "b", price: 200, stock: 0 }) },
      { role: "footwear", product: undefined },
    ]);
    expect(s).toMatchObject({
      count: 3, total: 300, availableTotal: 100, availableCount: 1, unavailableCount: 1, missingCount: 1,
    });
  });

  it("matches wardrobe pieces by category only", () => {
    const items = [{ category: "tshirt" as const }, { category: "hoodie" as const }, { category: "jeans" as const }];
    expect(wardrobeMatchCount("top", items)).toBe(2);
    expect(wardrobeMatchCount("bottom", items)).toBe(1);
    expect(wardrobeMatchCount("footwear", items)).toBe(0);
    expect(wardrobeMatchCount("unknown", items)).toBe(0);
  });
});

import { planCartLine } from "./outfit-availability";
describe("planCartLine", () => {
  const sized = p({ id: "s", price: 500, sizes: ["M", "L"], colors: ["black"] });
  it("never guesses a required size/colour", () => {
    expect(planCartLine(sized, {})).toEqual({ ok: false, reason: "choose" });
    expect(planCartLine(sized, { size: "M" })).toEqual({ ok: false, reason: "choose" });
    expect(planCartLine(sized, { size: "M", color: "black" })).toMatchObject({ ok: true, size: "M", color: "black", price: 500 });
  });
  it("refuses unavailable pieces and out-of-stock database variants", () => {
    expect(planCartLine(p({ id: "x", price: 1, stock: 0 }), {})).toEqual({ ok: false, reason: "unavailable" });
    const db = p({ id: "d", price: 900, sizes: ["M"], colors: ["red"], source: "db", variants: [{ id: "v1", size: "M", color: "red", price: 950, available: 0 }] });
    expect(planCartLine(db, { size: "M", color: "red" })).toEqual({ ok: false, reason: "variant-out" });
    const db2 = { ...db, variants: [{ id: "v1", size: "M", color: "red", price: 950, available: 3 }] } as LiveProduct;
    expect(planCartLine(db2, { size: "M", color: "red" })).toMatchObject({ ok: true, price: 950, variantId: "v1", stock: 3 });
  });
  it("needs no choice for products without options", () => {
    expect(planCartLine(p({ id: "n", price: 10 }), {})).toMatchObject({ ok: true, size: "FREE", color: "-" });
  });
});
