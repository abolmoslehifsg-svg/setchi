import { describe, expect, it } from "vitest";
import { CATALOG_SELECT, STOCK_SELECT, fetchStorefrontCatalog, mapCatalogRows as mapRaw, type CatalogClient, type CatalogQuery } from "./catalog-client";
import { formatPrice, isOrderable } from "@/data/products";
import { findVariant, choiceAvailable } from "@/lib/variants";

const V = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** The storefront_stock view rows that correspond to fixture variants (quantity - reserved), as the database would return them. */
const stockFrom = (rows: Record<string, unknown>[]) =>
  rows.flatMap((r) => ((r.product_variants as Record<string, unknown>[]) ?? []).filter((v) => v.is_active === true && v.inventory)
    .map((v) => { const i = (Array.isArray(v.inventory) ? v.inventory[0] : v.inventory) as { quantity: number; reserved: number }; return { variant_id: v.id, product_id: r.id, available: Math.max(0, i.quantity - i.reserved) }; }));
const mapCatalogRows = (rows: Record<string, unknown>[] | null) => mapRaw(rows, stockFrom(rows ?? []));
const row = (over: Record<string, unknown> = {}) => ({
  id: V(1), title: "Tee", title_fa: "تی‌شرت", description: "d", description_fa: "توضیح", tags: ["a"], status: "active",
  category: { slug: "hoodie", name_fa: "هودی" }, brand: null,
  sellers: { id: V(9), shop_name: "Shop", slug: "s", status: "approved" },
  product_images: [{ url: "https://img/2.jpg", sort_order: 2 }, { url: "https://img/1.jpg", sort_order: 1 }],
  product_variants: [
    { id: V(11), sku: "A", size: "M", color: "Black", price: 8_900_000, is_active: true, inventory: { quantity: 5, reserved: 2 } },
    { id: V(12), sku: "B", size: "L", color: "Black", price: 9_900_000, is_active: true, inventory: [{ quantity: 3, reserved: 3 }] },
    { id: V(13), sku: "C", size: "XL", color: "Black", price: 1_000_000, is_active: false, inventory: { quantity: 9, reserved: 0 } },
  ],
  ...over,
});

describe("mapCatalogRows (DB -> UI model)", () => {
  it("converts IRR to toman exactly once and shows it as toman", () => {
    const { products } = mapCatalogRows([row()]);
    expect(products).toHaveLength(1);
    const p = products[0];
    expect(p.price).toBe(890_000); // 8_900_000 IRR
    expect(formatPrice(p.price)).toBe(formatPrice(890_000));
    expect(p.variants?.map((v) => v.price)).toEqual([890_000, 990_000]);
    expect(p.source).toBe("db");
  });
  it("uses the real variant uuids and per-variant sellable stock taken from the storefront_stock view only", () => {
    const [p] = mapCatalogRows([row()]).products;
    expect(p.variants?.map((v) => [v.id, v.available])).toEqual([[V(11), 3], [V(12), 0]]);
    expect(findVariant(p, "M", "Black")?.id).toBe(V(11));
    expect(p.stock).toBe(3);
  });
  it("hides deactivated variants and does not list their size", () => {
    const [p] = mapCatalogRows([row()]).products;
    expect(p.variants?.some((v) => v.id === V(13))).toBe(false);
    expect(p.sizes).toEqual(["M", "L"]);
    expect(findVariant(p, "XL", "Black")).toBeUndefined();
  });
  it("zero stock: the variant stays visible but is not available; a product with no stock at all is not orderable", () => {
    const [p] = mapCatalogRows([row()]).products;
    expect(choiceAvailable(p, "L", "Black")).toBe(false);
    expect(choiceAvailable(p, "M", "Black")).toBe(true);
    const [none] = mapCatalogRows([row({ product_variants: [{ id: V(21), sku: "Z", size: "M", color: "Red", price: 10, is_active: true, inventory: { quantity: 0, reserved: 0 } }] })]).products;
    expect(none.stock).toBe(0);
    expect(none.inStock).toBe(false);
    expect(isOrderable(none)).toBe(false);
  });
  it("a variant with no row in the stock view has no stock (fail closed)", () => {
    const [p] = mapCatalogRows([row({ product_variants: [{ id: V(22), sku: "N", size: "M", color: "Red", price: 10, is_active: true, inventory: null }] })]).products;
    expect(p.variants?.[0].available).toBe(0);
  });
  it("never reads quantity/reserved from the product rows, even if a server returned them: only the view counts", () => {
    const rows = [row()];
    const withView = mapRaw(rows, [{ variant_id: V(11), product_id: V(1), available: 7 }]);
    expect(withView.products[0].variants?.find((v) => v.id === V(11))?.available).toBe(7); // not quantity-reserved = 3
    expect(withView.products[0].variants?.find((v) => v.id === V(12))?.available).toBe(0); // no view row -> 0 despite inventory data
    expect(mapRaw(rows, undefined).products[0].stock).toBe(0);
  });
  it("junk stock rows (negative, NaN, fractions) are clamped/ignored", () => {
    const [p] = mapRaw([row()], [{ variant_id: V(11), available: -5 }, { variant_id: V(12), available: "abc" }, { variant_id: "x", available: 3 }]).products;
    expect(p.variants?.map((v) => v.available)).toEqual([0, 0]);
    expect(mapRaw([row()], [{ variant_id: V(11), available: 2.9 }]).products[0].variants?.[0].available).toBe(2);
  });
  it("reserved > quantity never yields a negative stock", () => {
    const [p] = mapCatalogRows([row({ product_variants: [{ id: V(23), sku: "R", size: "M", color: "Red", price: 10, is_active: true, inventory: { quantity: 1, reserved: 4 } }] })]).products;
    expect(p.variants?.[0].available).toBe(0);
  });
  it("placeholders FREE / - are not offered as size/colour choices", () => {
    const [p] = mapCatalogRows([row({ product_variants: [{ id: V(24), sku: "F", size: "FREE", color: "-", price: 10, is_active: true, inventory: { quantity: 4, reserved: 0 } }] })]).products;
    expect(p.sizes).toEqual([]);
    expect(p.colors).toEqual([]);
    expect(findVariant(p, "FREE", "-")?.id).toBe(V(24));
  });
  it("skips non-active products, unapproved sellers, products without active variants, and prices that are not whole toman", () => {
    const r = mapCatalogRows([
      row({ id: V(2), status: "draft" }),
      row({ id: V(3), sellers: { id: V(9), status: "pending", shop_name: "x", slug: "x" } }),
      row({ id: V(4), sellers: null }),
      row({ id: V(5), product_variants: [{ id: V(31), sku: "I", size: "M", color: "-", price: 5, is_active: false, inventory: null }] }),
      row({ id: V(6), product_variants: [{ id: V(32), sku: "J", size: "M", color: "-", price: 15, is_active: true, inventory: { quantity: 1, reserved: 0 } }] }), // 15 IRR = 1.5 toman
    ]);
    expect(r.products).toEqual([]);
    expect(r.skipped.map((s) => s.productId)).toEqual(expect.arrayContaining([V(2), V(3), V(4), V(5), V(6)]));
  });
  it("accepts PostgREST bigint-as-string prices and rejects junk instead of rounding", () => {
    const ok = mapCatalogRows([row({ product_variants: [{ id: V(41), sku: "S", size: "M", color: "-", price: "8900000", is_active: true, inventory: { quantity: 1, reserved: 0 } }] })]);
    expect(ok.products[0].price).toBe(890_000);
    const bad = mapCatalogRows([row({ product_variants: [{ id: V(42), sku: "T", size: "M", color: "-", price: "12.5", is_active: true, inventory: { quantity: 1, reserved: 0 } }] })]);
    expect(bad.products).toEqual([]);
  });
  it("orders images by sort_order and falls back when there are none; empty input -> empty list", () => {
    expect(mapCatalogRows([row()]).products[0].images).toEqual(["https://img/1.jpg", "https://img/2.jpg"]);
    expect(mapCatalogRows([row({ product_images: [] })]).products[0].images).toHaveLength(1);
    expect(mapCatalogRows([]).products).toEqual([]);
    expect(mapCatalogRows(null).products).toEqual([]);
  });
});

function fakeClient(reply: { data?: unknown; error?: { message: string; code?: string } | null } | Error, stockReply: { data?: unknown; error?: { message: string; code?: string } | null } | Error = { data: [] }) {
  const filters: [string, string][] = [];
  const tables: string[] = [];
  const mk = (r: typeof reply, tag: string): CatalogQuery => {
    const q: CatalogQuery = {
      eq(c, v) { filters.push([tag + ":" + c, v]); return q; },
      order() { return q; },
      then(res, rej) {
        return (r instanceof Error ? Promise.reject(r) : Promise.resolve({ data: r.data ?? null, error: r.error ?? null })).then(res, rej);
      },
    };
    return q;
  };
  const client: CatalogClient = {
    from: (table) => ({ select: (cols: string) => { tables.push(table); filters.push([table + ":select", cols]); return table === "products" ? mk(reply, "products") : mk(stockReply, "stock"); } }),
  };
  return { client, filters, tables };
}

describe("fetchStorefrontCatalog", () => {
  it("asks only for active products of approved sellers and never for prices from anywhere but the DB", async () => {
    const f = fakeClient({ data: [row()] }, { data: [{ variant_id: V(11), product_id: V(1), available: 3 }] });
    const r = await fetchStorefrontCatalog(f.client);
    expect(r.ok && r.products).toHaveLength(1);
    expect(r.ok && r.products[0].variants?.[0].available).toBe(3);
    expect(f.filters).toContainEqual(["products:status", "active"]);
    expect(f.filters).toContainEqual(["products:sellers.status", "approved"]);
    expect(f.filters).toContainEqual(["products:product_variants.is_active", "true"]);
    const sel = f.filters.find(([k]) => k === "products:select")![1];
    expect(sel).toBe(CATALOG_SELECT);
    expect(sel).not.toMatch(/payout|legal|phone|owner_id/); // private seller columns are never requested
    expect(sel).not.toMatch(/inventory|quantity|reserved/); // internal counters are never requested
    expect(f.filters.find(([k]) => k === "storefront_stock:select")![1]).toBe(STOCK_SELECT);
    expect(STOCK_SELECT).not.toMatch(/quantity|reserved/);
    expect(f.tables.sort()).toEqual(["products", "storefront_stock"]); // never the inventory table
  });
  it("can fetch one product", async () => {
    const f = fakeClient({ data: [row()] });
    await fetchStorefrontCatalog(f.client, { productId: V(1) });
    expect(f.filters).toContainEqual(["products:id", V(1)]);
    expect(f.filters).toContainEqual(["stock:product_id", V(1)]);
  });
  it("empty catalog -> ok with no products", async () => {
    const r = await fetchStorefrontCatalog(fakeClient({ data: [] }).client);
    expect(r).toMatchObject({ ok: true, products: [] });
  });
  it("network failure -> network error, never partial/local data", async () => {
    const r = await fetchStorefrontCatalog(fakeClient(new TypeError("Failed to fetch")).client);
    expect(r).toMatchObject({ ok: false, kind: "network" });
  });
  it("a failure of the stock request fails the whole load (never shows products as in stock)", async () => {
    expect(await fetchStorefrontCatalog(fakeClient({ data: [row()] }, { error: { message: "permission denied for view storefront_stock", code: "42501" } }).client)).toMatchObject({ ok: false, kind: "denied" });
    expect(await fetchStorefrontCatalog(fakeClient({ data: [row()] }, new TypeError("Failed to fetch")).client)).toMatchObject({ ok: false, kind: "network" });
  });
  it("database error -> error (permission errors are classified)", async () => {
    expect(await fetchStorefrontCatalog(fakeClient({ error: { message: "boom", code: "XX000" } }).client)).toMatchObject({ ok: false, kind: "unknown" });
    expect(await fetchStorefrontCatalog(fakeClient({ error: { message: "permission denied for table products", code: "42501" } }).client)).toMatchObject({ ok: false, kind: "denied" });
  });
});
