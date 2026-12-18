import { describe, expect, it } from "vitest";
import { colorsCompatible, generateFromWardrobe, scoreOutfitItems } from "./engine";
import type { WardrobeItem, WardrobePrefs } from "./types";

const prefs: WardrobePrefs = { preferredColors: [], dislikedColors: [] };
const it_ = (id: string, category: WardrobeItem["category"], mainColor: string, over: Partial<WardrobeItem> = {}): WardrobeItem => ({
  id, imageData: "", name: id, category, mainColor, secondaryColors: [], pattern: "solid", style: "casual", season: "all", fit: "regular", createdAt: 1, ...over,
});
const COLORS = ["black", "white", "gray", "beige", "navy", "brown", "blue", "olive", "green", "red", "purple", "", "BLUE"];

describe("colour compatibility is symmetric and defined for bad input", () => {
  it("colorsCompatible(a,b) === colorsCompatible(b,a) for every pair of known/unknown colours", () => {
    for (const a of COLORS) for (const b of COLORS) expect(colorsCompatible(a, b), `${a}/${b}`).toBe(colorsCompatible(b, a));
  });
  it("one-directional entries now hold in both directions (blue<->navy, red<->gray, beige<->olive)", () => {
    expect(colorsCompatible("red", "navy")).toBe(true);
    expect(colorsCompatible("navy", "red")).toBe(true);
    expect(colorsCompatible("beige", "olive")).toBe(true);
    expect(colorsCompatible("olive", "beige")).toBe(true);
    expect(colorsCompatible("red", "green")).toBe(false);
    expect(colorsCompatible("green", "red")).toBe(false);
  });
  it("missing / non-string / empty colours are unknown: never compatible (even with themselves), case-insensitive otherwise", () => {
    expect(colorsCompatible(undefined, "black")).toBe(false);
    expect(colorsCompatible(undefined, undefined)).toBe(false);
    expect(colorsCompatible(null, "")).toBe(false);
    expect(colorsCompatible(5, "white")).toBe(false);
    expect(colorsCompatible(" BLUE ", "white")).toBe(true);
  });
});

describe("scoring does not depend on item order", () => {
  it("secondary colours count in both directions: reversed item order gives the same score", () => {
    const a = it_("a", "shirt", "red", { secondaryColors: ["navy"] });
    const b = it_("b", "pants", "green");
    const c = it_("c", "shoes", "navy", { secondaryColors: ["gray"] });
    const s1 = scoreOutfitItems([a, b, c], prefs).score;
    const s2 = scoreOutfitItems([c, b, a], prefs).score;
    const s3 = scoreOutfitItems([b, c, a], prefs).score;
    expect(s2).toBe(s1); expect(s3).toBe(s1);
  });
  it("generateFromWardrobe returns the same outfits however the wardrobe is ordered", () => {
    const w = [it_("t1", "tshirt", "white"), it_("t2", "shirt", "navy"), it_("p1", "jeans", "blue"), it_("p2", "pants", "black"),
      it_("s1", "shoes", "white"), it_("s2", "shoes", "black"), it_("j1", "jacket", "gray")];
    const ids = (r: ReturnType<typeof generateFromWardrobe>) => r.map((o) => `${o.score}:${o.items.map((i) => i.id).join("+")}`);
    expect(ids(generateFromWardrobe([...w].reverse(), prefs))).toEqual(ids(generateFromWardrobe(w, prefs)));
  });
  it("fewer than two pieces: score 0, no crash", () => {
    expect(scoreOutfitItems([], prefs).score).toBe(0);
    expect(scoreOutfitItems([it_("a", "shirt", "red")], prefs).score).toBe(0);
  });
});

describe("shoes and outerwear thresholds", () => {
  const top = it_("top", "shirt", "red"), bottom = it_("bot", "pants", "green");
  it("a shoe that clashes with both top and bottom is never suggested, even when it is the only shoe", () => {
    const out = generateFromWardrobe([top, bottom, it_("shoe", "shoes", "purple")], prefs);
    expect(out).toHaveLength(1);
    expect(out[0].items.map((i) => i.id)).toEqual(["top", "bot"]); // outfit without shoes
    expect(out[0].explanationFa).toMatch(/بدون کفش/);
  });
  it("picks the compatible shoe over a clashing one", () => {
    const out = generateFromWardrobe([top, bottom, it_("bad", "shoes", "purple"), it_("good", "shoes", "black")], prefs);
    expect(out[0].items.map((i) => i.id)).toContain("good");
    expect(out[0].items.map((i) => i.id)).not.toContain("bad");
  });
  it("an outer layer that clashes with the top is left out even if style and season match (same rule as shoes)", () => {
    const p = { ...prefs, style: "casual" as const, season: "winter" as const };
    const clash = it_("coat", "jacket", "purple", { season: "winter" });
    const out = generateFromWardrobe([top, bottom, clash], p);
    expect(out[0].items.map((i) => i.id)).toEqual(["top", "bot"]);
    const ok = generateFromWardrobe([top, bottom, it_("coat2", "jacket", "black", { season: "winter" })], p);
    expect(ok[0].items.map((i) => i.id)).toContain("coat2");
  });
  it("no outerwear in summer", () => {
    const out = generateFromWardrobe([top, bottom, it_("coat", "jacket", "black")], { ...prefs, season: "summer" });
    expect(out[0].items.map((i) => i.id)).not.toContain("coat");
  });
});

describe("missing or partial data", () => {
  it("empty wardrobe / no tops / no bottoms -> no outfits; items with missing colours and prefs without colour lists do not throw", () => {
    expect(generateFromWardrobe([], prefs)).toEqual([]);
    expect(generateFromWardrobe([it_("t", "shirt", "red")], prefs)).toEqual([]);
    const weird = [it_("t", "shirt", undefined as unknown as string), it_("b", "pants", "black", { secondaryColors: undefined as unknown as string[] })];
    expect(() => generateFromWardrobe(weird, {} as WardrobePrefs)).not.toThrow();
    expect(generateFromWardrobe(weird, {} as WardrobePrefs)[0].score).toBeGreaterThanOrEqual(0);
  });
});
