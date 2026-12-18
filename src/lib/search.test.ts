import { describe, expect, it } from "vitest";
import { hasSearchCriteria, normalizeFa, parseTomanInput, sanitizeQuery, searchLocalProducts } from "./search";
import { products } from "@/data/products";

describe("normalizeFa", () => {
  it("maps Arabic ي/ك, ZWNJ, Persian/Arabic digits, tatweel and case (same rules as SQL fa_norm)", () => {
    expect(normalizeFa("تي‌شرت كتان")).toBe("تی شرت کتان");
    expect(normalizeFa("۱۲۳٤٥٦")).toBe("123456");
    expect(normalizeFa("كــتاب")).toBe("کتاب");
    expect(normalizeFa("HoOdIe")).toBe("hoodie");
  });
});

describe("sanitizeQuery / parseTomanInput", () => {
  it("strips control characters, collapses spaces, caps the length, rejects non-strings", () => {
    expect(sanitizeQuery("  هودی \n\t  سیاه\u0000 ")).toBe("هودی سیاه");
    expect(sanitizeQuery("a".repeat(500))).toHaveLength(80);
    for (const v of [null, undefined, 5, {}, []]) expect(sanitizeQuery(v)).toBe("");
  });
  it("parses toman amounts with separators and Persian digits; ignores junk, negatives and absurd values", () => {
    expect(parseTomanInput("1,500,000")).toBe(1500000);
    expect(parseTomanInput("۱۲۳۴")).toBe(1234);
    expect(parseTomanInput("1 000")).toBe(1000);
    for (const v of ["", "abc", "-5", "1e9", "99999999999999999", "12.5x", null, {}]) expect(parseTomanInput(v as unknown)).toBeUndefined();
    expect(parseTomanInput(0)).toBe(0);
  });
  it("needs 2+ characters or a filter", () => {
    expect(hasSearchCriteria({ q: "" })).toBe(false);
    expect(hasSearchCriteria({ q: "ه" })).toBe(false);
    expect(hasSearchCriteria({ q: "هو" })).toBe(true);
    expect(hasSearchCriteria({ q: "", size: "M" })).toBe(true);
    expect(hasSearchCriteria({ q: "", minPrice: 0 })).toBe(true);
  });
});

describe("searchLocalProducts (demo mode, the real local catalog)", () => {
  const names = (q: Parameters<typeof searchLocalProducts>[1]) => searchLocalProducts(products, q).map((p) => p.nameFa);
  it("matches name, description, tag and category in Persian and Latin", () => {
    expect(names({ q: "هودی" }).length).toBeGreaterThanOrEqual(2);
    expect(names({ q: "cargo" })).toContain("شلوار کارگو ریلکس");
    expect(names({ q: "فلیس" })).toContain("هودی سنگین ضروری");
    expect(names({ q: "oversized" }).length).toBeGreaterThan(0);
  });
  it("is insensitive to Arabic vs Persian letters", () => {
    expect(names({ q: "تي شرت".replace(" ", "‌") }).sort()).toEqual(names({ q: "تی‌شرت" }).sort());
  });
  it("ranks a name match first", () => {
    expect(names({ q: "هودی" })[0]).toMatch(/هودی/);
  });
  it("applies category, size, colour and price filters; nothing matches nonsense", () => {
    expect(searchLocalProducts(products, { q: "", category: "hoodie" }).every((p) => p.category === "hoodie")).toBe(true);
    expect(searchLocalProducts(products, { q: "", size: "xxl" }).every((p) => p.sizes.some((s) => s.toUpperCase() === "XXL"))).toBe(true);
    expect(searchLocalProducts(products, { q: "", color: "black" }).length).toBeGreaterThan(0);
    expect(searchLocalProducts(products, { q: "", minPrice: 2_000_000 }).every((p) => p.price >= 2_000_000)).toBe(true);
    expect(searchLocalProducts(products, { q: "", maxPrice: 1_000_000 }).every((p) => p.price <= 1_000_000)).toBe(true);
    expect(names({ q: "zzzzqqq" })).toEqual([]);
    expect(names({ q: ".*[(" })).toEqual([]); // not interpreted as a regex
  });
});

import { MAX_SEARCH_OFFSET, nextSearchOffset } from "./search";
describe("pagination cap", () => {
  it("nextSearchOffset stops at the total and at the cap", () => {
    expect(nextSearchOffset(12, 30)).toBe(12);
    expect(nextSearchOffset(30, 30)).toBeNull();
    expect(nextSearchOffset(MAX_SEARCH_OFFSET + 12, 100000)).toBeNull();
    expect(nextSearchOffset(MAX_SEARCH_OFFSET, 100000)).toBe(MAX_SEARCH_OFFSET);
  });
});
describe("filter semantics are variant-level (same as the database)", () => {
  const base = { nameFa: "ت", name: "t", category: "c", price: 100 };
  it("colour, size and price must be satisfied by ONE variant", () => {
    const p = { ...base, price: 100, variants: [{ color: "Black", size: "M", price: 100 }, { color: "White", size: "L", price: 900 }] };
    expect(searchLocalProducts([p], { q: "", color: "Black", size: "L" })).toHaveLength(0); // black exists, L exists, but not together
    expect(searchLocalProducts([p], { q: "", color: "White", size: "L", minPrice: 500 })).toHaveLength(1);
    expect(searchLocalProducts([p], { q: "", color: "Black", minPrice: 500 })).toHaveLength(0);
  });
  it("products without variants behave as one variant at their own price", () => {
    const p = { ...base, colors: ["Black"], sizes: ["M"] };
    expect(searchLocalProducts([p], { q: "", color: "black", size: "m", minPrice: 100, maxPrice: 100 })).toHaveLength(1);
    expect(searchLocalProducts([p], { q: "", maxPrice: 99 })).toHaveLength(0);
  });
});
