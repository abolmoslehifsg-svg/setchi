import { describe, expect, it } from "vitest";
import { products } from "@/data/products";
import { generateRecommendations } from "./recommend";
import { sizeKindOf, sizeMatches, type SizeKind } from "./sizes";
import type { UserPreferences } from "@/types";

const basePrefs: UserPreferences = {
  gender: "male",
  ageRange: "",
  styles: [],
  colors: [],
  sizes: {},
  budget: "mid",
  occasion: [],
  preferredItems: [],
};

describe("size kinds (real seed catalog)", () => {
  it("maps every seed product to the right kind", () => {
    const expected: Record<string, SizeKind | null> = {
      "oversized-tshirt": "top",
      hoodie: "top",
      jacket: "top",
      "cargo-pants": "bottom",
      sneakers: "shoes",
      accessories: null,
    };
    for (const p of products) expect(sizeKindOf(p.category, p.sizes), p.id).toBe(expected[p.category]);
  });

  it("every catalog size matches itself for its own kind", () => {
    for (const p of products) {
      const kind = sizeKindOf(p.category, p.sizes);
      if (!kind) continue;
      for (const s of p.sizes) expect(sizeMatches(s, p.sizes, kind), `${p.id} ${s}`).toBe(true);
    }
  });

  it("infers the kind of custom categories from their sizes", () => {
    expect(sizeKindOf("c_x", ["S", "M"])).toBe("top");
    expect(sizeKindOf("c_x", ["40", "41", "42"])).toBe("shoes");
    expect(sizeKindOf("c_x", ["28", "30", "32"])).toBe("bottom");
    expect(sizeKindOf("c_x", [])).toBeNull();
  });
});

describe("size matching", () => {
  it("supports numeric waist sizes for cargo pants", () => {
    expect(sizeMatches("32", ["30", "32", "34"], "bottom")).toBe(true);
    expect(sizeMatches("38", ["30", "32", "34", "36"], "bottom")).toBe(false);
    expect(sizeMatches("28", ["28/30"], "bottom")).toBe(true);
    expect(sizeMatches("۳۲", ["30", "32"], "bottom")).toBe(true); // Persian digits
  });
  it("lets a letter preference match numeric waists (M ≈ 30–32)", () => {
    expect(sizeMatches("M", ["30", "32"], "bottom")).toBe(true);
    expect(sizeMatches("S", ["34", "36"], "bottom")).toBe(false);
  });
  it("never compares letters with shoe numbers or waist numbers with tops", () => {
    expect(sizeMatches("M", ["40", "41"], "shoes")).toBe(false);
    expect(sizeMatches("42", ["S", "M", "L"], "top")).toBe(false);
    expect(sizeMatches("42", ["40", "41", "42"], "shoes")).toBe(true);
  });
});

describe("recommendations use sizes", () => {
  const score = (sizes: UserPreferences["sizes"]) => {
    const r = generateRecommendations({ ...basePrefs, sizes, styles: ["streetwear"] }, 20);
    return new Map(r.map((x) => [x.outfit.id, x.matchScore]));
  };

  it("raises the score of outfits whose real products come in the chosen sizes", () => {
    const none = score({});
    const withSizes = score({ top: "M", bottom: "32", shoes: "42" });
    let raised = 0;
    for (const [id, s] of none) {
      expect(withSizes.get(id) ?? 0).toBeGreaterThanOrEqual(s);
      if ((withSizes.get(id) ?? 0) > s) raised++;
    }
    expect(raised).toBeGreaterThan(0);
  });

  it("a shoe size only counts for outfits that contain sneakers in that size", () => {
    const none = score({});
    const out = score({ shoes: "50" });
    for (const [id, s] of none) expect(out.get(id)).toBe(s);
  });
});
