import { describe, expect, it } from "vitest";
import type { LiveProduct } from "@/data/products";
import { buildAdvice, colorCombos, matchProducts, recommendedCategories, sizeHints } from "@/lib/style-advisor/engine";
import { EMPTY_PROFILE, validateDraft, EMPTY_DRAFT, type StyleProfile } from "@/lib/style-advisor/profile";

const product = (id: string, category: string, overrides: Partial<LiveProduct> = {}): LiveProduct => ({
  id,
  name: id,
  nameFa: `محصول ${id}`,
  description: "",
  descriptionFa: "",
  category,
  price: 500_000,
  sizes: ["S", "M", "L"],
  colors: ["Black"],
  images: ["/x.jpg"],
  tags: [],
  status: "open",
  ...overrides,
});

const profile = (overrides: Partial<StyleProfile> = {}): StyleProfile => ({
  ...EMPTY_PROFILE,
  ...overrides,
  measurements: { ...EMPTY_PROFILE.measurements, ...overrides.measurements },
});

describe("Style Advisor engine contract", () => {
  it("builds optional advice without requiring a complete profile", () => {
    const advice = buildAdvice(profile(), [product("hoodie", "hoodie")]);
    expect(advice.fitTips).toHaveLength(1);
    expect(advice.styleTips.length).toBeGreaterThan(0);
    expect(advice.picks.map((pick) => pick.product.id)).toContain("hoodie");
  });

  it("uses selected styles to order relevant product categories", () => {
    const categories = recommendedCategories(profile({ styles: ["streetwear"] }));
    expect(categories[0]).toBe("hoodie");
    expect(categories).toContain("cargo-pants");
  });

  it("uses entered measurements only for approximate size hints", () => {
    expect(sizeHints(profile({ measurements: { chestCm: 100, waistCm: 81 } }))).toMatchObject([
      { kind: "top", size: "M", basis: "دور سینه" },
      { kind: "bottom", size: "32", basis: "دور کمر" },
    ]);
    expect(sizeHints(profile())).toEqual([]);
  });

  it("returns only orderable products in the selected style categories", () => {
    const products = [
      product("available", "hoodie"),
      product("draft", "hoodie", { status: "draft" }),
      product("unrelated", "formal-shirt"),
    ];
    const result = matchProducts(profile({ styles: ["streetwear"] }), products);
    expect(result.picks.map((pick) => pick.product.id)).toEqual(["available"]);
  });

  it("keeps preferred colours separate from generated combinations", () => {
    const combos = colorCombos(["black"]);
    expect(combos.length).toBeGreaterThan(0);
    expect(combos.every((combo) => combo.colors.includes("black"))).toBe(true);
    expect(colorCombos([]).length).toBeGreaterThan(0);
  });

  it("rejects out-of-range numeric input while keeping every field optional", () => {
    expect(validateDraft(EMPTY_DRAFT).ok).toBe(true);
    const invalid = validateDraft({ ...EMPTY_DRAFT, heightCm: "50" });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.errors.heightCm).toMatch(/120/);
  });

  it("does not mutate the supplied catalogue", () => {
    const item = Object.freeze(product("hoodie", "hoodie"));
    const catalogue = Object.freeze([item]);
    expect(() => buildAdvice(profile({ styles: ["casual"] }), catalogue)).not.toThrow();
  });
});
