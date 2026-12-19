import { describe, expect, it } from "vitest";
import { assessSize, estimateSizes, productFit, readSizeChart, type ChartedProduct } from "./sizing";

const P = (over: Partial<ChartedProduct> = {}): ChartedProduct => ({
  id: "p", name: "p", nameFa: "p", description: "", descriptionFa: "", category: "hoodie", price: 1, sizes: ["S", "M", "L", "XL"], colors: ["Black"], images: ["/x.jpg"], tags: [], status: "open", ...over,
});
const chart = { S: { chestCm: 108, shouldersCm: 46 }, M: { chestCm: 114, shouldersCm: 48 }, L: { chestCm: 120, shouldersCm: 50 }, XL: { chestCm: 128, shouldersCm: 52 } };
const variants = (stock: Record<string, number>) => Object.entries(stock).map(([size, available]) => ({ id: `v-${size}`, size, color: "Black", price: 1, available }));

describe("estimateSizes (no product chart): always approximate", () => {
  it("each measurement matters: chest, shoulders, waist, hips", () => {
    expect(estimateSizes({ chestCm: 100 })[0]).toMatchObject({ kind: "top", size: "M", approximate: true });
    expect(estimateSizes({ chestCm: 100, shouldersCm: 50 })[0]).toMatchObject({ size: "M", alternatives: ["XL"] });
    expect(estimateSizes({ shouldersCm: 43 })[0]).toMatchObject({ kind: "top", size: "M" });
    expect(estimateSizes({ waistCm: 81 })[0]).toMatchObject({ kind: "bottom", size: "32" });
    expect(estimateSizes({ waistCm: 81, hipsCm: 100 })[0]).toMatchObject({ kind: "bottom", size: "34", alternatives: ["32"] }); // larger dimension wins
  });
  it("oversized adds the next size up; nothing without measurements; height alone gives no size", () => {
    expect(estimateSizes({ chestCm: 100 }, "oversized")[0].alternatives).toEqual(["L"]);
    expect(estimateSizes({})).toEqual([]);
    expect(estimateSizes({ inseamCm: 80 })).toEqual([]);
  });
});

describe("productFit / readSizeChart", () => {
  it("fit comes from the field, then tags/name; unknown stays null", () => {
    expect(productFit(P({ fit: "slim" }))).toBe("slim");
    expect(productFit(P({ tags: ["relaxed"] }))).toBe("oversized");
    expect(productFit(P({ name: "Slim jeans" }))).toBe("slim");
    expect(productFit(P())).toBeNull();
  });
  it("a chart is sanitised: bad values, bad rows and oversized charts are dropped", () => {
    expect(readSizeChart(P())).toBeNull();
    const c = readSizeChart(P({ sizeChart: { m: { chestCm: 114, waistCm: -5, hipsCm: NaN as unknown as number }, X: {}, Y: "bad" as never } }));
    expect(c).toEqual({ M: { chestCm: 114 } });
    const big = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`S${i}`, { chestCm: 100 }]));
    expect(Object.keys(readSizeChart(P({ sizeChart: big }))!)).toHaveLength(20);
  });
});

describe("assessSize with a product chart -> verified", () => {
  it("picks the size whose garment measurements fit the wanted ease, in stock only", () => {
    const a = assessSize(P({ sizeChart: chart, source: "db", variants: variants({ S: 2, M: 2, L: 2, XL: 2 }) }), { chestCm: 100, shouldersCm: 44 }, "regular");
    expect(a).toMatchObject({ status: "verified", size: "M" }); // chest ease 14 ok; S ease 8 (<10)
    expect(a.checked).toEqual(["دور سینه", "عرض شانه"]);
    expect(a.variantId).toBe("v-M");
  });
  it("fit preference changes the verdict (oversized wants more ease)", () => {
    const base = { sizeChart: chart, source: "db" as const, variants: variants({ S: 1, M: 1, L: 1, XL: 1 }) };
    expect(assessSize(P(base), { chestCm: 100 }, "regular").size).toBe("M");
    expect(assessSize(P(base), { chestCm: 100 }, "oversized").size).toBe("L"); // wants 18+ cm of ease
    expect(assessSize(P(base), { chestCm: 100 }, "slim").size).toBe("S");
    expect(assessSize(P(base), { chestCm: 90 }, "slim")).toMatchObject({ status: "no-fit" }); // even S has ease 18
  });
  it("sold-out fitting size is never suggested: no-fit with an honest note, or the next fitting in-stock size", () => {
    const soldM = P({ sizeChart: chart, source: "db", variants: variants({ S: 1, M: 0, L: 0, XL: 0 }) });
    const a = assessSize(soldM, { chestCm: 100 }, "regular");
    expect(a.status).toBe("no-fit");
    expect(a.note).toMatch(/موجود نیست/);
    expect(a.size).toBeUndefined();
    const alt = assessSize(P({ sizeChart: { M: { chestCm: 114 }, L: { chestCm: 118 } }, source: "db", variants: variants({ M: 0, L: 4 }) }), { chestCm: 100 }, "regular");
    expect(alt).toMatchObject({ status: "verified", size: "L" });
  });
  it("no size fits at all -> no-fit", () => {
    expect(assessSize(P({ sizeChart: chart }), { chestCm: 150 }, "regular")).toMatchObject({ status: "no-fit" });
  });
  it("bottoms use waist, hips and inseam of the chart", () => {
    const pants = P({ category: "cargo-pants", sizes: ["30", "32", "34"], sizeChart: { "30": { waistCm: 80, hipsCm: 104, inseamCm: 78 }, "32": { waistCm: 86, hipsCm: 110, inseamCm: 80 }, "34": { waistCm: 92, hipsCm: 116, inseamCm: 82 } } });
    const a = assessSize(pants, { waistCm: 80, hipsCm: 100, inseamCm: 79 }, "regular");
    expect(a).toMatchObject({ status: "verified", size: "32" });
    expect(a.checked).toEqual(expect.arrayContaining(["دور کمر", "دور باسن", "طول داخل پا"]));
    // inseam too long for chart -> that dimension alone excludes the size
    expect(assessSize(pants, { waistCm: 80, inseamCm: 70 }, "regular").status).toBe("no-fit");
  });
  it("a chart that lacks the entered dimensions falls back to an estimate and says so", () => {
    const a = assessSize(P({ sizeChart: { M: { lengthCm: 70 } } }), { chestCm: 100 }, "regular");
    expect(a.status).toBe("estimated");
    expect(a.note).toMatch(/جدول سایز این محصول/);
  });
  it("garment length relative to height is exposed for verified tops only when height is known", () => {
    const c = P({ sizeChart: { M: { chestCm: 114, lengthCm: 70 } } });
    expect(assessSize(c, { chestCm: 100 }, "regular", [], 175).lengthCm).toBe(70);
    expect(assessSize(c, { chestCm: 100 }, "regular").lengthCm).toBeUndefined();
  });
});

describe("assessSize without a chart -> estimated / none", () => {
  it("is labelled approximate and only offers sizes in stock", () => {
    const a = assessSize(P({ source: "db", variants: variants({ M: 3, L: 0 }) }), { chestCm: 100 }, undefined);
    expect(a).toMatchObject({ status: "estimated", size: "M" });
    expect(a.note).toMatch(/تقریبی/);
    expect(a.note).toMatch(/جدول سایز ندارد/);
  });
  it("estimated size sold out -> none, remembers the estimate, suggests no size", () => {
    const a = assessSize(P({ source: "db", variants: variants({ M: 0, L: 3 }) }), { chestCm: 100 }, undefined);
    expect(a).toMatchObject({ status: "none", unavailableEstimate: "M" });
    expect(a.size).toBeUndefined();
  });
  it("no relevant measurement, accessories and shoes never get an invented size", () => {
    expect(assessSize(P(), {}, undefined).status).toBe("none");
    expect(assessSize(P(), { waistCm: 80 }, undefined).status).toBe("none"); // hoodie needs chest/shoulders
    expect(assessSize(P({ category: "sneakers", sizes: ["40", "41"] }), { chestCm: 100, waistCm: 80 }, undefined).status).toBe("none");
  });
  it("height alone never produces a size", () => {
    expect(assessSize(P(), {}, undefined, [], 180).status).toBe("none");
  });
  it("prefers an in-stock variant in a liked colour", () => {
    const vs = [{ id: "a", size: "M", color: "Olive", price: 1, available: 1 }, { id: "b", size: "M", color: "Black", price: 1, available: 1 }];
    expect(assessSize(P({ source: "db", variants: vs }), { chestCm: 100 }, undefined, ["black"]).variantId).toBe("b");
  });
});

