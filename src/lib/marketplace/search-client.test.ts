import { describe, expect, it } from "vitest";
import { searchStorefront, type SearchRpcClient } from "./search-client";

const P1 = "00000000-0000-4000-8000-0000000000a1";
const P2 = "00000000-0000-4000-8000-0000000000a2";
const V = (n: number) => `00000000-0000-4000-8000-00000000b${String(n).padStart(3, "0")}`;
const prodRow = (id: string, n: number) => ({
  id, title: `T${n}`, title_fa: `نام${n}`, description: "", description_fa: "", tags: [], status: "active", created_at: "2026-01-01",
  category: { slug: "hoodie", name_fa: "هودی" }, brand: { name: "Acme", name_fa: "آکمه" }, sellers: { id: "s", shop_name: "shop", slug: "s", status: "approved" },
  product_images: [{ url: "https://x/y.jpg", sort_order: 0 }], product_variants: [{ id: V(n), sku: `S${n}`, size: "M", color: "Black", price: 8_900_000, is_active: true }],
});

function fake(opts: { rpc?: { data?: unknown; error?: { message: string; code?: string } | null; throws?: boolean }; rows?: unknown[]; stock?: unknown[] } = {}) {
  const log: { fn: string; args?: unknown; table?: string; filters: [string, string, unknown][] }[] = [];
  const client = {
    rpc: (fn: string, args: Record<string, unknown>) => {
      log.push({ fn, args, filters: [] });
      if (opts.rpc?.throws) return Promise.reject(new TypeError("Failed to fetch"));
      return Promise.resolve({ data: opts.rpc?.data ?? [], error: opts.rpc?.error ?? null });
    },
    from: (table: string) => ({
      select: () => {
        const entry = { fn: "from", table, filters: [] as [string, string, unknown][] };
        log.push(entry);
        const q = {
          eq: (c: string, v: string) => (entry.filters.push(["eq", c, v]), q),
          in: (c: string, v: string[]) => (entry.filters.push(["in", c, v]), q),
          order: () => q,
          then: (res: (v: unknown) => unknown) => res({ data: table === "products" ? opts.rows ?? [] : opts.stock ?? [], error: null }),
        };
        return q;
      },
    }),
  };
  return { client: client as unknown as SearchRpcClient, log };
}

describe("searchStorefront", () => {
  it("does nothing without criteria (no request at all)", async () => {
    const { client, log } = fake();
    expect(await searchStorefront(client, { q: "" })).toEqual({ ok: true, products: [], total: 0, offset: 0 });
    expect(await searchStorefront(client, { q: "ه" })).toMatchObject({ products: [] });
    expect(log).toEqual([]);
  });

  it("sends the text, filters and toman→IRR prices to the RPC; loads only the returned ids; keeps the DB order", async () => {
    const { client, log } = fake({
      rpc: { data: [{ product_id: P2, total_count: 7 }, { product_id: P1, total_count: 7 }] },
      rows: [prodRow(P1, 1), prodRow(P2, 2)],
      stock: [{ variant_id: V(1), product_id: P1, available: 3 }, { variant_id: V(2), product_id: P2, available: 0 }],
    });
    const r = await searchStorefront(client, { q: "هودی", category: "hoodie", size: "M", color: "Black", minPrice: 500_000, maxPrice: 1_000_000 }, 12, 12);
    expect(log[0].fn).toBe("search_storefront_products");
    expect((log[0] as { args: unknown }).args).toEqual({ p_query: "هودی", p_category: "hoodie", p_color: "Black", p_size: "M", p_min_price: 5_000_000, p_max_price: 10_000_000, p_limit: 12, p_offset: 12 });
    // catalog rows are fetched by id only (never the whole catalog)
    const prod = log.find((l) => l.table === "products")!;
    expect(prod.filters).toContainEqual(["in", "id", [P2, P1]]);
    expect(log.find((l) => l.table === "storefront_stock")!.filters).toContainEqual(["in", "product_id", [P2, P1]]);
    expect(log.some((l) => l.table === "inventory")).toBe(false);
    if (!r.ok) throw new Error("expected ok");
    expect(r.total).toBe(7);
    expect(r.products.map((p) => p.id)).toEqual([P2, P1]);
    expect(r.products[1]).toMatchObject({ brandFa: "آکمه", stock: 3, price: 890000, source: "db" });
    expect(r.products[0].inStock).toBe(false); // availability comes from the stock view
  });

  it("empty result, products that vanished between the two calls, junk rows", async () => {
    expect(await searchStorefront(fake({ rpc: { data: [] } }).client, { q: "zzz" })).toEqual({ ok: true, products: [], total: 0, offset: 0 });
    const gone = fake({ rpc: { data: [{ product_id: P1, total_count: 1 }, { product_id: 5 }, null] }, rows: [] });
    expect(await searchStorefront(gone.client, { q: "ab" })).toMatchObject({ ok: true, products: [] });
    expect(await searchStorefront(fake({ rpc: { data: "nope" } }).client, { q: "ab" })).toMatchObject({ ok: true, products: [] });
  });

  it("classifies permission errors, other database errors and network failures", async () => {
    expect(await searchStorefront(fake({ rpc: { error: { message: "permission denied for function", code: "42501" } } }).client, { q: "ab" })).toMatchObject({ ok: false, kind: "denied" });
    expect(await searchStorefront(fake({ rpc: { error: { message: "boom" } } }).client, { q: "ab" })).toMatchObject({ ok: false, kind: "unknown" });
    expect(await searchStorefront(fake({ rpc: { throws: true } }).client, { q: "ab" })).toMatchObject({ ok: false, kind: "network" });
  });
});
