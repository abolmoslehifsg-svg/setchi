import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { products } from "@/data/products";
import { buildSampleCatalogPayload, sampleSku, validateImportPayload } from "./catalog-import";
import { safeNextPath } from "@/lib/safe-next";

describe("sample catalog import payload", () => {
  const payload = buildSampleCatalogPayload(products);
  it("one product per sample, one variant per size x colour, SKUs and refs unique", () => {
    expect(payload.products).toHaveLength(products.length);
    for (const p of products) {
      const out = payload.products.find((x) => x.external_ref === `sample:${p.id}`)!;
      expect(out.variants).toHaveLength(p.sizes.length * p.colors.length);
    }
    expect(validateImportPayload(payload)).toEqual([]);
  });
  it("prices are IRR: toman x 10, exactly once", () => {
    const p1 = payload.products.find((p) => p.external_ref === "sample:p1")!;
    expect(new Set(p1.variants.map((v) => v.price_irr))).toEqual(new Set([8_900_000]));
  });
  it("has no ids of its own: the database assigns the uuids; samples are tagged", () => {
    expect(JSON.stringify(payload)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(payload.products.every((p) => p.tags.includes("sample") && p.external_ref.startsWith("sample:"))).toBe(true);
    expect(payload.products.every((p) => p.variants.every((v) => v.sku.startsWith("SMP-")))).toBe(true);
  });
  it("SKUs are deterministic (that is what makes a re-run idempotent)", () => {
    expect(sampleSku("p1", "M", "Black")).toBe("SMP-P1-M-BLACK");
    expect(buildSampleCatalogPayload(products)).toEqual(payload);
  });
  it("detects duplicates and bad prices", () => {
    const bad = structuredClone(payload);
    bad.products[0].variants.push({ ...bad.products[0].variants[0] });
    bad.products[1].variants[0].price_irr = 15;
    const problems = validateImportPayload(bad);
    expect(problems.join("\n")).toMatch(/duplicate sku/);
    expect(problems.join("\n")).toMatch(/bad price/);
  });
  it("the committed seed file is in sync with src/data/products.ts (run `npm run seed:sample` if this fails)", () => {
    const committed = readFileSync(resolve(process.cwd(), "supabase/seed/sample_catalog.json"), "utf8");
    expect(JSON.parse(committed)).toEqual(payload);
  });
});

describe("safeNextPath", () => {
  it.each([["/cart/", "/cart/"], ["/a?b=1", "/a?b=1"]])("allows %s", (i, o) => expect(safeNextPath(i)).toBe(o));
  it.each([[null], [""], ["//evil.com"], ["https://evil.com"], ["/\\evil.com"], ["javascript:alert(1)"], ["/a\nb"]])("rejects %s", (i) => expect(safeNextPath(i)).toBe("/"));
});
