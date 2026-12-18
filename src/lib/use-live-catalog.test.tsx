// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => {
  const s = {
    configured: true,
    reply: { data: [] as unknown, error: null as null | { message: string } } as { data?: unknown; error?: { message: string } | null } | Error,
    requests: 0,
    filters: [] as [string, string][],
    stock: null as null | unknown[], // storefront_stock rows; null = derive from the catalog fixture
    tables: [] as string[],
    delays: [] as number[], // per products request: artificial latency (ms), consumed in order
  };
  const query = (table: string) => {
    const q: Record<string, unknown> = {
      eq: (c: string, v: string) => { s.filters.push([c, v]); return q; },
      order: () => q,
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => {
        s.requests++;
        if (table === "storefront_stock") {
          const rows = s.stock ?? ((s.reply as { data?: unknown[] }).data ?? []).flatMap((p) => (((p as { product_variants?: { id: string }[] }).product_variants) ?? []).map((v) => ({ variant_id: v.id, product_id: (p as { id: string }).id, available: 3 })));
          return Promise.resolve({ data: rows, error: null }).then(res, rej);
        }
        const r = s.reply; // captured when the request is sent
        const d = s.delays.shift() ?? 0;
        const result = r instanceof Error ? Promise.reject(r) : Promise.resolve({ data: r.data ?? null, error: r.error ?? null });
        return (d > 0 ? new Promise((ok) => setTimeout(ok, d)).then(() => result) : result).then(res, rej);
      },
    };
    return q;
  };
  return { s, client: { from: (t: string) => ({ select: () => { s.tables.push(t); return query(t); } }) } };
});
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => h.s.configured, getSupabase: () => (h.s.configured ? h.client : null) }));

import { useLiveCatalog, useLiveProduct } from "./use-live-catalog";
import { products as seed } from "@/data/products";
/** Key of the REMOVED local product catalog. Nothing writes it any more; the tests plant it to prove it is never read. */
const CATALOG_STORAGE_KEY = "setchi_catalog_v1";
import { CATALOG_UPDATED_EVENT } from "./catalog-storage";
import { formatPrice } from "@/data/products";

const V = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const dbRow = (id: string, over: Record<string, unknown> = {}) => ({
  id, title: "T", title_fa: "محصول دیتابیس", description: "", description_fa: "", tags: [], status: "active",
  category: { slug: "hoodie", name_fa: "هودی" }, sellers: { id: V(9), shop_name: "S", slug: "s", status: "approved" }, product_images: [],
  product_variants: [{ id: V(100), sku: "X", size: "M", color: "Black", price: 8_900_000, is_active: true }],
  ...over,
});

let root: Root; let el: HTMLElement;
type Catalog = ReturnType<typeof useLiveCatalog>;
let cat: Catalog;
let one: ReturnType<typeof useLiveProduct>;
function Probe({ id }: { id?: string }) {
  cat = useLiveCatalog();
  one = useLiveProduct(id ?? "", true);
  return null;
}
const mount = async (id?: string) => { act(() => root.render(createElement(Probe, { id }))); await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };

beforeEach(() => {
  localStorage.clear(); h.s.configured = true; h.s.requests = 0; h.s.filters = []; h.s.tables = []; h.s.stock = null; h.s.delays = []; h.s.reply = { data: [] };
  el = document.createElement("div"); root = createRoot(el);
});
afterEach(() => act(() => root.unmount()));

describe("database catalog mode (Supabase configured)", () => {
  it("starts empty and not ready (never shows the sample products), then shows DB products with variants and toman prices", async () => {
    h.s.reply = { data: [dbRow(V(1))] };
    act(() => root.render(createElement(Probe)));
    expect(cat.ready).toBe(false);
    expect(cat.products).toEqual([]);
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect(cat).toMatchObject({ ready: true, error: null, source: "db" });
    expect(cat.products).toHaveLength(1);
    expect(cat.products[0].variants?.[0]).toMatchObject({ id: V(100), price: 890_000, available: 3 });
    expect(formatPrice(cat.products[0].price)).toBe(formatPrice(890_000));
  });
  it("does NOT mix in the sample catalog or admin-edited localStorage products", async () => {
    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify([{ ...seed[0], id: "local-only", nameFa: "محلی" }]));
    h.s.reply = { data: [dbRow(V(1))] };
    await mount();
    const ids = cat.products.map((p) => p.id);
    expect(ids).toEqual([V(1)]);
    expect(ids).not.toContain("p1");
    expect(ids).not.toContain("local-only");
  });
  it("empty database -> ready, no products, no error", async () => {
    h.s.reply = { data: [] };
    await mount();
    expect(cat).toMatchObject({ ready: true, error: null, products: [] });
  });
  it("network error -> error state with NO fallback to local products; reload retries", async () => {
    h.s.reply = new TypeError("Failed to fetch");
    await mount();
    expect(cat.ready).toBe(true);
    expect(cat.error).toMatch(/ارتباط/);
    expect(cat.products).toEqual([]);
    h.s.reply = { data: [dbRow(V(1))] };
    await act(async () => { cat.reload(); await new Promise((r) => setTimeout(r, 5)); });
    expect(cat.error).toBeNull();
    expect(cat.products).toHaveLength(1);
  });
  it("only active products of approved sellers are requested", async () => {
    await mount();
    expect(h.s.filters).toContainEqual(["status", "active"]);
    expect(h.s.filters).toContainEqual(["sellers.status", "approved"]);
    expect(h.s.tables).not.toContain("inventory"); // the browser never reads the inventory table
  });
  it("a product by id is found; a malformed id is 'not found' without any request", async () => {
    h.s.reply = { data: [dbRow(V(1))] };
    await mount(V(1));
    expect(one.product?.id).toBe(V(1));
    h.s.requests = 0;
    await mount("p1"); // old local id
    expect(one.product).toBeUndefined();
    expect(one.ready).toBe(true);
    // the catalog hook of the same render still queried, but the by-id hook itself made no request for "p1"
    expect(h.s.filters.filter(([c, v]) => c === "id" && v === "p1")).toEqual([]);
  });
});

describe("demo mode (Supabase not configured)", () => {
  it("keeps the bundled sample catalog (+ admin edits) and makes no database request", async () => {
    h.s.configured = false;
    await mount("p1");
    expect(cat).toMatchObject({ ready: true, error: null, source: "local" });
    expect(cat.products.map((p) => p.id)).toEqual(expect.arrayContaining(["p1", "p12"]));
    expect(one.product?.id).toBe("p1");
    expect(h.s.requests).toBe(0);
  });
  it("a leftover local product catalog is IGNORED in demo mode (admin products live in the database only; changed in Phase 12)", async () => {
    h.s.configured = false;
    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify([{ ...seed[0], id: "local-only" }]));
    await mount();
    expect(cat.products.map((p) => p.id)).not.toContain("local-only");
    expect(cat.products.length).toBeGreaterThan(0);
    expect(cat.source).toBe("local");
  });
});

describe("database catalog refreshes after an admin write (CATALOG_UPDATED_EVENT)", () => {
  it("a mounted catalog re-reads the database when the event is dispatched", async () => {
    h.s.reply = { data: [dbRow(V(1))] };
    await mount();
    expect(cat.products.map((p) => p.id)).toEqual([V(1)]);
    const before = h.s.requests;
    h.s.reply = { data: [dbRow(V(1)), dbRow(V(2), { title_fa: "محصول تازه" })] };
    await act(async () => { window.dispatchEvent(new Event(CATALOG_UPDATED_EVENT)); await new Promise((r) => setTimeout(r, 5)); });
    expect(h.s.requests).toBeGreaterThan(before);
    expect(cat.products.map((p) => p.id).sort()).toEqual([V(1), V(2)]);
    expect(cat).toMatchObject({ ready: true, error: null, source: "db" });
  });
  it("the products stay visible during the refresh (no blank flash) and a removed product disappears afterwards", async () => {
    h.s.reply = { data: [dbRow(V(1)), dbRow(V(2))] };
    await mount();
    h.s.reply = { data: [dbRow(V(2))] };
    h.s.delays = [30];
    await act(async () => { window.dispatchEvent(new Event(CATALOG_UPDATED_EVENT)); await new Promise((r) => setTimeout(r, 5)); });
    expect(cat.ready).toBe(true);
    expect(cat.products).toHaveLength(2);
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(cat.products.map((p) => p.id)).toEqual([V(2)]);
  });
  it("a slow older response never overwrites a newer one", async () => {
    h.s.reply = { data: [dbRow(V(1), { title_fa: "قدیمی" })] };
    h.s.delays = [60]; // the initial load is slow
    act(() => root.render(createElement(Probe, {})));
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    h.s.reply = { data: [dbRow(V(2), { title_fa: "جدید" })] };
    await act(async () => { window.dispatchEvent(new Event(CATALOG_UPDATED_EVENT)); await new Promise((r) => setTimeout(r, 5)); });
    expect(cat.products.map((p) => p.id)).toEqual([V(2)]);
    await act(async () => { await new Promise((r) => setTimeout(r, 90)); }); // the old response arrives late
    expect(cat.products.map((p) => p.id)).toEqual([V(2)]);
  });
  it("the listener is removed on unmount (no request after unmount)", async () => {
    h.s.reply = { data: [dbRow(V(1))] };
    await mount();
    act(() => root.unmount());
    const n = h.s.requests;
    window.dispatchEvent(new Event(CATALOG_UPDATED_EVENT));
    await new Promise((r) => setTimeout(r, 10));
    expect(h.s.requests).toBe(n);
    root = createRoot(el); // afterEach unmounts it again
  });
  it("demo mode is untouched by the event (still the bundled catalog, no database request)", async () => {
    h.s.configured = false;
    await mount();
    await act(async () => { window.dispatchEvent(new Event(CATALOG_UPDATED_EVENT)); await new Promise((r) => setTimeout(r, 5)); });
    expect(h.s.requests).toBe(0);
    expect(cat.source).toBe("local");
  });
});
