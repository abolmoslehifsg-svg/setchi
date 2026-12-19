import { describe, expect, it } from "vitest";
import type { LiveProduct } from "@/data/products";
import { buildAdvice, colorCombos, matchProducts, sizeHints } from "./engine";
import { EMPTY_PROFILE, type StyleProfile } from "./profile";

const P = (id: string, category: string, over: Partial<LiveProduct> = {}): LiveProduct => ({
  id, name: id, nameFa: `محصول ${id}`, description: "", descriptionFa: "", category, price: 500_000, sizes: ["S", "M", "L"], colors: ["Black"], images: ["/x.jpg"], tags: [], status: "open", ...over,
});
const catalog = [
  P("hood-black", "hoodie", { colors: ["Black"], fit: "oversized" }),
  P("hood-olive", "hoodie", { colors: ["Olive"] }),
  P("tee", "oversized-tshirt", { colors: ["White"] }),
  P("cargo", "cargo-pants", { sizes: ["30", "32"], colors: ["Khaki"] }),
  P("sold-out", "hoodie", { stock: 0 }),
  P("draft", "hoodie", { status: "draft" }),
  P("closed", "hoodie", { status: "closed" }),
];
const prof = (o: Partial<StyleProfile> = {}): StyleProfile => ({ ...EMPTY_PROFILE, ...o });

describe("matchProducts: only real, available catalog products", () => {
  it("every pick is an object of the given catalog; unavailable, draft and closed products never appear", () => {
    const { picks, considered } = matchProducts(prof({ styles: ["streetwear"] }), catalog, 20);
    const ids = picks.map((p) => p.product.id);
    expect(ids).not.toContain("sold-out");
    expect(ids).not.toContain("draft");
    expect(ids).not.toContain("closed");
    for (const p of picks) expect(catalog).toContain(p.product);
    expect(considered).toBe(4);
  });
  it("an empty catalog (or one with nothing relevant) gives no picks — never invented products", () => {
    expect(matchProducts(prof({ styles: ["streetwear"] }), []).picks).toEqual([]);
    expect(matchProducts(prof({ styles: ["minimalist"] }), [P("acc-less", "unknown-cat")]).picks).toEqual([]);
  });
  it("colour and fit preferences raise a product, with human-readable reasons", () => {
    const { picks } = matchProducts(prof({ styles: ["streetwear"], colors: ["black"], fit: "oversized" }), catalog);
    expect(picks[0].product.id).toBe("hood-black");
    expect(picks[0].reasons.join(" ")).toMatch(/رنگ/);
    expect(picks[0].reasons.join(" ")).toMatch(/برش/);
  });
  it("database products: a size hint is matched against variants that are really in stock", () => {
    const db = P("db-hood", "hoodie", { source: "db", sizes: ["M", "L"], variants: [
      { id: "v1", size: "M", color: "Black", price: 500_000, available: 0 },
      { id: "v2", size: "L", color: "Black", price: 500_000, available: 3 },
    ] });
    const m = matchProducts(prof({ styles: ["casual"], measurements: { chestCm: 100 } }), [db]).picks[0]; // chest 100 -> M, but M is sold out
    expect(m.sizeNote).toBe("no-match");
    const l = matchProducts(prof({ styles: ["casual"], measurements: { chestCm: 108 } }), [db]).picks[0]; // -> L, in stock
    expect(l.sizeNote).toBe("match");
    expect(matchProducts(prof({ styles: ["casual"] }), [P("all-out", "hoodie", { source: "db", variants: [{ id: "v", size: "M", color: "Black", price: 1, available: 0 }] })]).picks).toEqual([]);
  });
  it("is deterministic and respects the limit", () => {
    const a = matchProducts(prof({ styles: ["casual"] }), catalog, 2);
    expect(a.picks).toHaveLength(2);
    expect(matchProducts(prof({ styles: ["casual"] }), catalog, 2).picks.map((p) => p.product.id)).toEqual(a.picks.map((p) => p.product.id));
  });
});

describe("advice texts", () => {
  const all = (a: ReturnType<typeof buildAdvice>) => [...a.fitTips, ...a.styleTips, ...a.proportionTips].map((t) => `${t.title} ${t.text}`).join(" ") + a.colorCombos.map((c) => c.noteFa).join(" ");
  it("never uses judgmental / body-shaming wording, for any height and fit", () => {
    for (const heightCm of [undefined, 150, 172, 195]) for (const fit of [undefined, "oversized", "regular", "slim"] as const) {
      const text = all(buildAdvice(prof({ heightCm, fit, styles: ["streetwear", "modern"], colors: ["black"] }), catalog));
      expect(text).not.toMatch(/چاق|لاغر|بد‌?ترکیب|مشکل|عیب|پنهان|بپوشان|اصلاح|باید|نباید|ممنوع|زشت/);
    }
  });
  it("works with a minimal profile (a single choice) and with no products", () => {
    const a = buildAdvice(prof({ colors: ["navy"] }), []);
    expect(a.colorCombos.length).toBeGreaterThan(0);
    expect(a.picks).toEqual([]);
    expect(a.fitTips).toHaveLength(1);
  });
  it("height gives different optional ideas per band", () => {
    const ids = (h: number) => buildAdvice(prof({ heightCm: h }), []).proportionTips.map((t) => t.id)[0];
    expect(new Set([ids(150), ids(172), ids(195)]).size).toBe(3);
  });
});

describe("colours and size hints", () => {
  it("combos start from the chosen colours; without a choice neutral starters are offered; 'colorful' adds an accent idea", () => {
    expect(colorCombos(["black"]).every((c) => c.colors.includes("black"))).toBe(true);
    expect(colorCombos([]).length).toBeGreaterThan(0);
    expect(colorCombos(["colorful"]).some((c) => c.id === "accent")).toBe(true);
    expect(new Set(colorCombos(["black", "white"]).map((c) => c.id)).size).toBe(colorCombos(["black", "white"]).length);
  });
  it("size hints come only from measurements and are approximate letter/waist sizes", () => {
    expect(sizeHints(prof())).toEqual([]);
    expect(sizeHints(prof({ measurements: { chestCm: 100, waistCm: 81 } }))).toMatchObject([
      { kind: "top", size: "M", basis: "دور سینه" }, { kind: "bottom", size: "32", basis: "دور کمر" },
    ]);
    expect(sizeHints(prof({ heightCm: 180, fit: "slim" }))).toEqual([]);
  });
});
