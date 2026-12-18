import { describe, expect, it } from "vitest";
import { csvKey, parseProductCsv } from "./admin-csv";

// The CSV rules of the old local importer, now expressed on the pure parser (persisting is tested in
// marketplace/admin-products-client.test.ts and supabase/tests/admin-roundtrip.test.ts).
const CSV = [
  "nameFa,category,price,stock,sizes,colors",
  "تی‌شرت تست,oversized-tshirt,500000,5,M;L,Black",
  "کمربند تست,accessories,120000,3,,",
  "تی‌شرت تست,oversized-tshirt,999,1,S,Red", // duplicate inside the file
  ",hoodie,100,1,M,Black", // empty name
  "بدون قیمت,hoodie,,1,M,Black",
].join("\n");

describe("parseProductCsv", () => {
  it("keeps valid rows, rejects bad/duplicate rows and reports each one with its line", () => {
    const r = parseProductCsv(CSV);
    expect(r.rows.map((x) => x.titleFa)).toEqual(["تی‌شرت تست", "کمربند تست"]);
    expect(r.rejected).toHaveLength(3);
    expect(r.rejected.join("\n")).toMatch(/تکراری/);
    expect(r.rejected.join("\n")).toMatch(/نام خالی/);
    expect(r.rejected.join("\n")).toMatch(/قیمت/);
    expect(r.rejected.join("\n")).toMatch(/ردیف 4/);
  });
  it("reads price, stock, sizes and colours; an empty stock cell means 'keep' (null); sizes/colours may use ; , or spaces", () => {
    const [a, b] = parseProductCsv(CSV).rows;
    expect(a).toMatchObject({ priceToman: 500000, stock: 5, sizes: ["M", "L"], colors: ["Black"] });
    expect(b).toMatchObject({ priceToman: 120000, stock: 3, sizes: [], colors: [] });
    expect(parseProductCsv("nameFa,category,price,stock,sizes,colors\nتی‌شرت تست,oversized-tshirt,500000,,,").rows[0].stock).toBeNull();
  });
  it("matches Arabic letter variants and spacing in the identity key; the same file always gives the same keys", () => {
    expect(csvKey("كمربند  تست", "Accessories")).toBe(csvKey("کمربند تست", "accessories"));
    expect(parseProductCsv(CSV).rows.map((r) => r.key)).toEqual(parseProductCsv(CSV).rows.map((r) => r.key));
  });
  it("reports ALL rejected rows (no 50-row cut-off)", () => {
    const rows = Array.from({ length: 80 }, (_, i) => `,hoodie,${i + 1},1,M,Black`);
    expect(parseProductCsv(["nameFa,category,price,stock,sizes,colors", ...rows].join("\n")).rejected).toHaveLength(80);
  });
  it("an `id` column is the identity (same id twice in a file is a duplicate even with different names)", () => {
    const r = parseProductCsv("id,nameFa,category,price,stock\nmy-sku-1,کلاه,accessories,50000,1\nmy-sku-1,کلاه ۲,accessories,60000,1");
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].fileId).toBe("my-sku-1");
    expect(r.rejected).toHaveLength(1);
  });
  it("rejects absurd prices and non-numeric stock instead of passing unsafe numbers on", () => {
    const r = parseProductCsv("nameFa,category,price,stock\nA,accessories," + "9".repeat(30) + ",1\nB,accessories,100,x");
    expect(r.rows).toEqual([]);
    expect(r.rejected).toHaveLength(2);
  });
});
