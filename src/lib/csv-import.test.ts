// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { importCsvDetailed, loadCatalog } from "./admin-catalog";

const CSV = [
  "nameFa,category,price,stock,sizes,colors",
  "تی‌شرت تست,oversized-tshirt,500000,5,M;L,Black",
  "کمربند تست,accessories,120000,3,,",
  "تی‌شرت تست,oversized-tshirt,999,1,S,Red", // duplicate inside the file
  ",hoodie,100,1,M,Black", // empty name
  "بدون قیمت,hoodie,,1,M,Black",
].join("\n");

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe("importCsvDetailed", () => {
  it("creates drafts, rejects bad/duplicate rows and reports each one", () => {
    const before = loadCatalog().length;
    const r = importCsvDetailed(CSV);
    expect(r.added).toBe(2);
    expect(r.updated).toBe(0);
    expect(r.rejected).toHaveLength(3);
    expect(r.rejected.join("\n")).toMatch(/تکراری/);
    expect(r.rejected.join("\n")).toMatch(/نام خالی/);
    expect(r.rejected.join("\n")).toMatch(/قیمت/);
    expect(loadCatalog()).toHaveLength(before + 2);
    expect(r.list.filter((p) => p.nameFa === "تی‌شرت تست")).toHaveLength(1);
  });

  it("re-importing the same file creates no duplicates and updates in place", () => {
    importCsvDetailed(CSV);
    const count = loadCatalog().length;
    const second = importCsvDetailed(CSV);
    expect(second.added).toBe(0);
    expect(second.updated).toBe(0);
    expect(second.skipped).toBe(2);
    expect(loadCatalog()).toHaveLength(count);
    const third = importCsvDetailed(CSV);
    expect(third.added).toBe(0);
    expect(loadCatalog()).toHaveLength(count);
  });

  it("updates price/stock of an existing product, keeps sizes when the cell is empty, matches Arabic letter variants", () => {
    importCsvDetailed(CSV);
    const r = importCsvDetailed("nameFa,category,price,stock,sizes,colors\nكمربند  تست,accessories,150000,9,,");
    expect(r.added).toBe(0);
    expect(r.updated).toBe(1);
    const p = loadCatalog().find((x) => x.nameFa === "کمربند تست")!;
    expect(p.price).toBe(150000);
    expect(p.stock).toBe(9);
    const t = importCsvDetailed("nameFa,category,price,stock,sizes,colors\nتی‌شرت تست,oversized-tshirt,500000,,,");
    expect(t.updated).toBe(0);
    expect(t.skipped).toBe(1);
    const shirt = loadCatalog().find((x) => x.nameFa === "تی‌شرت تست")!;
    expect(shirt.sizes.length).toBeGreaterThan(0);
    expect(shirt.stock).toBe(5);
  });

  it("reports ALL rejected rows (no 50-row cut-off)", () => {
    const rows = Array.from({ length: 80 }, (_, i) => `,hoodie,${i + 1},1,M,Black`);
    const r = importCsvDetailed(["nameFa,category,price,stock,sizes,colors", ...rows].join("\n"));
    expect(r.rejected).toHaveLength(80);
  });

  it("keeps ids stable and reports created / updated / skipped / rejected separately", () => {
    importCsvDetailed(CSV);
    const idBefore = loadCatalog().find((x) => x.nameFa === "کمربند تست")!.id;
    const r = importCsvDetailed(
      "nameFa,category,price,stock,sizes,colors\nکمربند تست,accessories,130000,3,,\nتی‌شرت تست,oversized-tshirt,500000,5,M;L,Black\nمحصول جدید,hoodie,90000,2,M,Red\n,hoodie,1,1,,"
    );
    expect(r).toMatchObject({ added: 1, updated: 1, skipped: 1 });
    expect(r.rejected).toHaveLength(1);
    expect(loadCatalog().find((x) => x.nameFa === "کمربند تست")!.id).toBe(idBefore);
  });

  it("new products get a deterministic id (same after delete + re-import) and may carry their own id", () => {
    const one = "nameFa,category,price,stock\nکلاه,accessories,50000,1";
    const a = importCsvDetailed(one).list.find((p) => p.nameFa === "کلاه")!.id;
    localStorage.clear();
    const b = importCsvDetailed(one).list.find((p) => p.nameFa === "کلاه")!.id;
    expect(a).toBe(b);
    localStorage.clear();
    const c = importCsvDetailed("id,nameFa,category,price,stock\nmy-sku-1,کلاه ۲,accessories,50000,1").list;
    expect(c.some((p) => p.id === "my-sku-1")).toBe(true);
    // same id again with a different name matches by id -> no duplicate
    const d = importCsvDetailed("id,nameFa,category,price,stock\nmy-sku-1,کلاه ۲,accessories,60000,1");
    expect(d.added).toBe(0);
    expect(d.updated).toBe(1);
  });

  it("rejects absurd prices and non-numeric stock instead of storing unsafe numbers", () => {
    const r = importCsvDetailed("nameFa,category,price,stock\nA,accessories," + "9".repeat(30) + ",1\nB,accessories,100,x");
    expect(r.added).toBe(0);
    expect(r.rejected).toHaveLength(2); // A: unsafe price, B: stock "x" is not a number
  });
});
