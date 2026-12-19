import { describe, expect, it } from "vitest";
import type { LiveProduct } from "@/data/products";
import { buildAdvice, matchProducts, measurementNotes } from "./engine";
import { colorAdvice, colorsHarmonize, COLOR_LIMITATION } from "./colors";
import { buildOutfits } from "./outfits";
import { EMPTY_PROFILE, validateDraft, EMPTY_DRAFT, type StyleProfile } from "./profile";
import type { ChartedProduct } from "./sizing";

const P = (id: string, category: string, over: Partial<ChartedProduct> = {}): ChartedProduct => ({
  id, name: id, nameFa: `محصول ${id}`, description: "", descriptionFa: "", category, price: 500_000, sizes: ["S", "M", "L"], colors: ["Black"], images: ["/x.jpg"], tags: [], status: "open", ...over,
});
const prof = (o: Partial<StyleProfile> = {}): StyleProfile => ({ ...EMPTY_PROFILE, ...o });
const stock = (m: Record<string, number>) => Object.entries(m).map(([size, available]) => ({ id: `v-${size}`, size, color: "Black", price: 1, available }));
const BAD = /چاق|لاغر|بد‌?ترکیب|مشکل|عیب|پنهان|بپوشان|اصلاح|نباید|ممنوع|زشت|برازنده نیست|به تو نمی‌آید|اشتباه است/;

describe("every collected measurement has a purpose", () => {
  const full = prof({ heightCm: 175, fit: "oversized", measurements: { chestCm: 100, waistCm: 81, hipsCm: 100, shouldersCm: 48, inseamCm: 80 } });
  it("one note per entered measurement, each explaining what it was used for", () => {
    const notes = measurementNotes(full);
    expect(notes.map((n) => n.field).sort()).toEqual(["chestCm", "heightCm", "hipsCm", "inseamCm", "shouldersCm", "waistCm"]);
    for (const n of notes) { expect(n.usedFor.length).toBeGreaterThan(20); expect(n.usedFor).not.toMatch(BAD); }
    expect(new Set(notes.map((n) => n.usedFor)).size).toBe(notes.length); // not repetitive
  });
  it("only entered measurements are listed; empty profile -> none", () => {
    expect(measurementNotes(prof({ measurements: { chestCm: 100 } })).map((n) => n.field)).toEqual(["chestCm"]);
    expect(measurementNotes(prof())).toEqual([]);
  });
  it("height -> garment length range, inseam -> trouser length options (rounded from the numbers entered)", () => {
    const h = measurementNotes(prof({ heightCm: 180 }))[0].usedFor;
    expect(h).toMatch(/70 تا 77/);
    expect(measurementNotes(prof({ measurements: { inseamCm: 80 } }))[0].usedFor).toMatch(/80 سانتی‌متر.*83 سانتی‌متر/);
  });
  it("changing a measurement changes the output; each one influences something", () => {
    const base = buildAdvice(full, []);
    const vary = (m: Partial<StyleProfile["measurements"]>, h = 175) => buildAdvice({ ...full, heightCm: h, measurements: { ...full.measurements, ...m } }, []);
    expect(JSON.stringify(vary({ chestCm: 118 }).sizeHints)).not.toBe(JSON.stringify(base.sizeHints));
    expect(JSON.stringify(vary({ waistCm: 94 }).sizeHints)).not.toBe(JSON.stringify(base.sizeHints));
    expect(JSON.stringify(vary({ hipsCm: 120 }).sizeHints)).not.toBe(JSON.stringify(base.sizeHints));
    expect(JSON.stringify(vary({ shouldersCm: 40 }).sizeHints)).not.toBe(JSON.stringify(base.sizeHints));
    expect(JSON.stringify(vary({ inseamCm: 90 }).proportionTips)).not.toBe(JSON.stringify(base.proportionTips));
    expect(JSON.stringify(vary({}, 195).measurementNotes)).not.toBe(JSON.stringify(base.measurementNotes));
  });
  it("shoulders wider than chest suggests a dropped-shoulder / roomier cut, in neutral words", () => {
    const a = buildAdvice(prof({ measurements: { chestCm: 100, shouldersCm: 50 } }), []);
    const t = a.proportionTips.find((x) => x.id === "prop-shoulders");
    expect(t?.text).toMatch(/شانه‌ی افتاده/);
    expect(t?.text).not.toMatch(BAD);
  });
  it("missing and partial profiles never block results; an empty profile still returns advice and products", () => {
    const catalog = [P("h", "hoodie"), P("c", "cargo-pants", { sizes: ["30", "32"] })];
    for (const p of [prof(), prof({ heightCm: 170 }), prof({ measurements: { waistCm: 80 } }), prof({ styles: ["casual"] })]) {
      const a = buildAdvice(p, catalog);
      expect(a.picks.length).toBeGreaterThan(0);
      expect(a.fitTips).toHaveLength(1);
    }
  });
  it("invalid values are rejected by validation and never reach the engine", () => {
    const r = validateDraft({ ...EMPTY_DRAFT, heightCm: "50", chestCm: "abc", waistCm: "999" });
    expect(r.ok).toBe(false);
  });
});

describe("colours: liked vs complementary, no body inference", () => {
  it("liked colours are exactly what the user picked; complementary ideas are separate and explain their basis", () => {
    const a = colorAdvice(["black", "olive"]);
    expect(a.liked).toEqual(["black", "olive"]);
    expect(a.basis).toBe("preferences");
    expect(a.complementary.length).toBeGreaterThan(0);
    expect(a.complementary.every((c) => /انتخاب کردی/.test(c.noteFa))).toBe(true);
  });
  it("without picks, the palette comes from the chosen style (or neutrals) and is labelled so", () => {
    const s = colorAdvice([], ["streetwear"]);
    expect(s.liked).toEqual([]);
    expect(s.basis).toBe("style");
    expect(s.complementary[0].noteFa).toMatch(/استایل/);
    expect(colorAdvice([]).basis).toBe("neutral");
  });
  it("measurements do not change colour advice at all", () => {
    const a = buildAdvice(prof({ colors: ["navy"], styles: ["casual"] }), []);
    const b = buildAdvice(prof({ colors: ["navy"], styles: ["casual"], heightCm: 150, measurements: { chestCm: 130, waistCm: 120, hipsCm: 140 } }), []);
    expect(b.color).toEqual(a.color);
  });
  it("states its limitation and never makes absolute or appearance-based claims", () => {
    const a = buildAdvice(prof({ colors: ["black", "colorful"], styles: ["modern"] }), []);
    expect(a.color.limitationFa).toBe(COLOR_LIMITATION);
    expect(a.color.limitationFa).toMatch(/تحلیل رنگ پوست.*انجام نمی‌شود/);
    expect(a.color.complementary.map((c) => c.noteFa).join(" ")).not.toMatch(BAD);
  });
  it("harmony rule: neutrals, same colour and listed pairs work together; unknown colours do not", () => {
    expect(colorsHarmonize(["black"], ["olive"])).toBe(true);
    expect(colorsHarmonize(["olive"], ["olive"])).toBe(true);
    expect(colorsHarmonize(["navy"], ["brown"])).toBe(false);
    expect(colorsHarmonize([], ["black"])).toBe(false);
  });
});

describe("product picks: chart verification, availability, explanations", () => {
  const charted = P("verified", "hoodie", { source: "db", sizeChart: { S: { chestCm: 108 }, M: { chestCm: 114 }, L: { chestCm: 122 } }, variants: stock({ S: 1, M: 2, L: 1 }), tags: ["oversized"] });
  it("a verified pick carries the in-stock variant, a note, and a single distinct-facts explanation", () => {
    const { picks } = matchProducts(prof({ styles: ["streetwear"], colors: ["black"], fit: "regular", measurements: { chestCm: 100 } }), [charted]);
    expect(picks[0].size).toMatchObject({ status: "verified", size: "M", variantId: "v-M" });
    expect(picks[0].explanation).toMatch(/^این مدل به دلیل .+ می‌تواند گزینه‌ی مناسبی برای استایل «استریت‌ویر» باشد\.$/);
    expect(picks[0].explanation).not.toMatch(BAD);
    const words = picks[0].explanation.split(/[\s،]+/);
    expect(new Set(words.filter((w) => w.length > 4)).size).toBeGreaterThan(words.filter((w) => w.length > 4).length * 0.7);
  });
  it("a product whose chart says nothing fits (or fitting sizes are sold out) is excluded and counted", () => {
    const soldOut = P("sold", "hoodie", { source: "db", sizeChart: { M: { chestCm: 114 } }, variants: [...stock({ M: 0 }), { id: "x", size: "XL", color: "Black", price: 1, available: 5 }] });
    const tooSmall = P("small", "hoodie", { sizeChart: { S: { chestCm: 90 }, M: { chestCm: 96 } } });
    const r = matchProducts(prof({ styles: ["casual"], measurements: { chestCm: 120 } }), [charted, soldOut, tooSmall]);
    expect(r.picks.map((p) => p.product.id)).toEqual([]);
    expect(r.excludedBySize).toBe(3);
  });
  it("without measurements nothing is excluded by size", () => {
    const r = matchProducts(prof({ styles: ["casual"] }), [charted]);
    expect(r.excludedBySize).toBe(0);
    expect(r.picks[0].size.status).toBe("none");
  });
  it("products without a chart stay visible, labelled approximate; no chart is ever invented", () => {
    const plain = P("plain", "hoodie");
    const r = matchProducts(prof({ styles: ["casual"], measurements: { chestCm: 100 } }), [plain]);
    expect(r.picks[0].size.status).toBe("estimated");
    expect(r.picks[0].size.note).toMatch(/تقریبی/);
    expect((plain as ChartedProduct).sizeChart).toBeUndefined();
  });
  it("a verified length is described relative to height; fit text comes from the product, never invented", () => {
    const longTee = P("long", "oversized-tshirt", { sizeChart: { M: { chestCm: 114, lengthCm: 90 } } });
    const r = matchProducts(prof({ styles: ["casual"], heightCm: 175, measurements: { chestCm: 100 } }), [longTee]);
    expect(r.picks[0].explanation).toMatch(/طول بلندتر از معمول/);
    expect(r.picks[0].explanation).not.toMatch(/برش آزاد|برش جمع/); // unknown fit is not claimed
  });
  it("does not mutate the catalog it is given", () => {
    const cat = Object.freeze([Object.freeze(charted)]) as readonly LiveProduct[];
    expect(() => buildAdvice(prof({ styles: ["casual"], measurements: { chestCm: 100 } }), cat)).not.toThrow();
  });
  it("draft / closed / sold-out products never appear, charted or not", () => {
    const list = [P("d", "hoodie", { status: "draft" }), P("c", "hoodie", { status: "closed" }), P("s", "hoodie", { stock: 0 })];
    expect(buildAdvice(prof({ styles: ["casual"] }), list).picks).toEqual([]);
    expect(buildAdvice(prof(), []).outfits).toEqual([]);
  });
});

describe("outfits", () => {
  const cat = [
    P("tee-white", "oversized-tshirt", { colors: ["White"], tags: ["oversized"] }),
    P("hood-black", "hoodie", { colors: ["Black"] }),
    P("cargo-olive", "cargo-pants", { sizes: ["30", "32"], colors: ["Olive"] }),
    P("cargo-slim", "cargo-pants", { sizes: ["30", "32"], colors: ["Black"], tags: ["slim"] }),
    P("sneaker", "sneakers", { sizes: ["40", "41"], colors: ["White"] }),
  ];
  it("pairs real in-stock tops and bottoms, with distinct tops/bottoms and reasons, max 3", () => {
    const a = buildAdvice(prof({ styles: ["streetwear"], colors: ["black"] }), cat);
    expect(a.outfits.length).toBeGreaterThan(0);
    expect(a.outfits.length).toBeLessThanOrEqual(3);
    expect(new Set(a.outfits.map((o) => o.top.id)).size).toBe(a.outfits.length);
    for (const o of a.outfits) { expect(cat).toContain(o.top); expect(cat).toContain(o.bottom); expect(o.reasons.length).toBeGreaterThan(0); expect(o.reasons.join(" ")).not.toMatch(BAD); }
  });
  it("volume balance: a roomy top with a slimmer bottom is noted; nothing is claimed when fit is unknown", () => {
    const o = buildOutfits([{ product: cat[0], score: 50 }, { product: cat[3], score: 50 }])[0];
    expect(o.reasons.join(" ")).toMatch(/حجم متعادل/);
    const unknown = buildOutfits([{ product: cat[1], score: 50 }, { product: cat[2], score: 50 }])[0];
    expect(unknown.reasons.join(" ")).not.toMatch(/حجم|گشاد|جمع/);
  });
  it("needs both a top and a bottom; empty input gives nothing", () => {
    expect(buildOutfits([])).toEqual([]);
    expect(buildOutfits([{ product: cat[0], score: 1 }])).toEqual([]);
  });
});
