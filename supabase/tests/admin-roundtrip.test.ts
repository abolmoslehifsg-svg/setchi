/**
 * Phase 12 round-trip tests: the REAL admin data layer (src/lib/marketplace/admin-products-client.ts) and the REAL storefront
 * data layer (catalog-client.ts) run against a PGlite database that has every migration, RLS policies and the admin RPCs.
 *
 * What is simulated: PGlite is Postgres 17 in WASM with hand-made roles and a fake auth.uid() — NOT a Supabase project. The adapter below
 * stands in for PostgREST/supabase-js: it runs `rpc()` as the SQL function call and answers the exact `select()` strings the two data
 * layers send with equivalent nested-JSON SQL (embedding syntax itself is NOT exercised), always under the caller's database role so RLS
 * applies. Storage is an in-memory map. The real PostgREST, Supabase Auth and Storage services were not tested.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { bulkPrice, deleteAdminProduct, listAdminProducts, saveAdminProduct, setAdminProductStatus, type AdminClient } from "@/lib/marketplace/admin-products-client";
import { fetchStorefrontCatalog, type CatalogClient } from "@/lib/marketplace/catalog-client";
import { ADMIN_PRODUCT_SELECT, type ProductInput } from "@/lib/admin-products-model";
import { CATALOG_SELECT } from "@/lib/marketplace/catalog-client";

const sql = (f: string) => readFileSync(resolve(__dirname, "..", f), "utf8");
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = U(1), CUSTOMER = U(2), OWNER = U(4), PENDING_OWNER = U(5);
const SHOP = U(101), SHOP_PENDING = U(102);
const P1 = U(501), P2 = U(502);

let db: PGlite;
const objects = new Map<string, Blob>();

async function run<T>(uid: string | null, query: string): Promise<{ data: T | null; error: { message: string; code?: string } | null }> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  try {
    return { data: (await db.query(query)).rows as unknown as T, error: null };
  } catch (e) {
    const err = e as { message: string; code?: string };
    return { data: null, error: { message: err.message, code: err.code } };
  } finally {
    await db.exec("reset role;");
  }
}

const adminSelect = `select coalesce(json_agg(r order by r.created_at desc), '[]'::json) j from (select p.id, p.seller_id, p.title, p.title_fa, p.description, p.description_fa, p.status, p.tags, p.created_at,
  (select to_json(s) from (select id, shop_name, status from public.sellers where id = p.seller_id) s) seller,
  (select to_json(c) from (select slug, name_fa from public.categories where id = p.category_id) c) category,
  (select coalesce(json_agg(i order by i.sort_order), '[]'::json) from (select url, storage_path, sort_order from public.product_images where product_id = p.id) i) product_images,
  (select coalesce(json_agg(v), '[]'::json) from (select v.id, v.size, v.color, v.price, v.compare_at_price, v.is_active,
     (select to_json(x) from (select quantity, reserved from public.inventory where variant_id = v.id) x) inventory from public.product_variants v where v.product_id = p.id) v) product_variants
  from public.products p) r`;
const storefrontSelect = (eq: Record<string, string>) => `select coalesce(json_agg(r order by r.created_at desc), '[]'::json) j from (select p.id, p.title, p.title_fa, p.description, p.description_fa, p.tags, p.status, p.created_at,
  (select to_json(c) from (select slug, name_fa from public.categories where id = p.category_id) c) category, null::json brand,
  (select to_json(s) from (select id, shop_name, slug, status from public.sellers where id = p.seller_id) s) sellers,
  (select coalesce(json_agg(i order by i.sort_order), '[]'::json) from (select url, sort_order from public.product_images where product_id = p.id) i) product_images,
  (select coalesce(json_agg(v), '[]'::json) from (select v.id, v.sku, v.size, v.color, v.price, v.is_active from public.product_variants v where v.product_id = p.id ${eq["product_variants.is_active"] === "true" ? "and v.is_active" : ""}) v) product_variants
  from public.products p join public.sellers s on s.id = p.seller_id where true ${eq.status ? `and p.status = '${eq.status}'` : ""} ${eq["sellers.status"] ? `and s.status = '${eq["sellers.status"]}'` : ""} ${eq.id ? `and p.id = '${eq.id}'` : ""}) r`;

/** supabase-js stand-in for one signed-in (or anonymous) caller. */
function client(uid: string | null): AdminClient & CatalogClient {
  const select = (table: string, cols: string) => {
    const eq: Record<string, string> = {};
    const q: Record<string, unknown> = {
      eq: (c: string, v: string) => { eq[c] = v; return q; },
      order: () => q,
      then: (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => (async () => {
        if (table === "products" && cols === ADMIN_PRODUCT_SELECT) { const r = await run<{ j: unknown }[]>(uid, adminSelect); return { data: r.data?.[0]?.j ?? null, error: r.error }; }
        if (table === "products" && cols === CATALOG_SELECT) { const r = await run<{ j: unknown }[]>(uid, storefrontSelect(eq)); return { data: r.data?.[0]?.j ?? null, error: r.error }; }
        if (table === "storefront_stock") { const r = await run<unknown[]>(uid, `select variant_id, product_id, available from public.storefront_stock ${eq.id ? "" : ""}${eq.product_id ? `where product_id = '${eq.product_id}'` : ""}`); return { data: r.data, error: r.error }; }
        throw new Error(`adapter does not know select(${table}, ${cols})`);
      })().then(a, b),
    };
    return q as never;
  };
  return {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      const names = Object.keys(args);
      const lit = (v: unknown) => (v === null ? "null" : typeof v === "number" ? String(v) : typeof v === "object" ? `$j$${JSON.stringify(v)}$j$::jsonb` : `'${String(v).replace(/'/g, "''")}'`);
      const r = await run<{ r: unknown }[]>(uid, `select public.${fn}(${names.map((n) => lit(args[n])).join(", ")}) as r`);
      return { data: r.data?.[0]?.r ?? null, error: r.error };
    },
    from: (table: string) => ({ select: (cols: string) => select(table, cols) }) as never,
    storage: { from: () => ({
      upload: async (path: string, body: Blob) => { objects.set(path, body); return { data: {}, error: null }; },
      remove: async (paths: string[]) => { for (const p of paths) objects.delete(p); return { data: [], error: null }; },
      getPublicUrl: (p: string) => ({ data: { publicUrl: `https://project.supabase.test/storage/v1/object/public/product-images/${p}` } }),
    }) },
  } as unknown as AdminClient & CatalogClient;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;`);
  await db.exec(sql("schema.sql").replace(/create extension if not exists "pgcrypto";/, ""));
  await db.exec(sql("rls.sql"));
  await db.exec(sql("commerce.sql"));
  for (const m of ["20261217_catalog_import", "20261218_storefront_read_policies", "20261219_inventory_stock_view", "20261220_search_products", "20261221_integrity_hardening", "20261222_search_indexes", "20261223_admin_products"]) await db.exec(sql(`migrations/${m}.sql`));
  await db.exec(`grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on all tables in schema public to anon, authenticated;
    grant execute on all functions in schema public to anon, authenticated;`);
  await db.exec(sql("rls.sql").slice(sql("rls.sql").indexOf("revoke select on public.sellers")));
  await db.exec(sql("commerce.sql").slice(sql("commerce.sql").indexOf("-- ---------- grants ----------")));
  await db.exec(`revoke all on function public._release_reservation(uuid), public._seller_order_for_caller(uuid), public.new_order_code() from anon, authenticated, public;
    revoke all on function public.import_sample_catalog(uuid, jsonb, public.product_status), public.set_sample_catalog_status(uuid, public.product_status) from public, anon, authenticated;`);
  const mig = sql("migrations/20261223_admin_products.sql");
  await db.exec(mig.slice(mig.indexOf("-- ---------- grants ----------"), mig.indexOf("-- ---------- Storage bucket")));
  for (const [id, role] of [[ADMIN, "admin"], [CUSTOMER, "customer"], [OWNER, "seller"], [PENDING_OWNER, "seller"]] as const) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev'); insert into public.profiles (id, role) values ('${id}', '${role}') on conflict (id) do update set role = excluded.role;`);
  }
  await db.exec(`insert into public.sellers (id, owner_id, shop_name, slug, status) values ('${SHOP}', '${OWNER}', 'Real shop', 'real', 'approved'), ('${SHOP_PENDING}', '${PENDING_OWNER}', 'Pending shop', 'pend', 'pending');
    insert into public.categories (slug, name_fa) values ('hoodie', 'هودی');`);
});

const input = (over: Partial<ProductInput> = {}): ProductInput => ({
  id: P1, sellerId: SHOP, categorySlug: "hoodie", titleFa: "هودی رفت‌وبرگشت", descriptionFa: "توضیح", status: "draft", tags: ["x"], images: [],
  variants: [{ size: "M", color: "Black", priceToman: 890_000, quantity: 5 }, { size: "L", color: "Black", priceToman: 950_000, quantity: 0 }], ...over,
});
const png = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
const storefront = async (uid: string | null = null) => {
  const r = await fetchStorefrontCatalog(client(uid));
  if (!r.ok) throw new Error(r.message);
  return r.products;
};

describe("admin data layer -> database -> storefront data layer", () => {
  it("unauthenticated and non-admin callers cannot use ANY admin data-layer operation (direct API calls, database says no)", async () => {
    for (const uid of [null, CUSTOMER, OWNER]) {
      const c = client(uid);
      const results = [await saveAdminProduct(c, input()), await deleteAdminProduct(c, P1), await setAdminProductStatus(c, P1, "open"), await bulkPrice(c, null, "discount", 10)];
      for (const r of results) expect(r, String(uid)).toMatchObject({ ok: false });
      expect(results[0]).toMatchObject({ kind: uid ? "forbidden" : "session" });
    }
    expect((await db.query<{ n: number }>("select count(*)::int n from public.products")).rows[0].n).toBe(0);
  });

  it("a DRAFT created by an admin is stored with all related rows but is NOT in the storefront; publishing makes it appear with the same ids", async () => {
    const admin = client(ADMIN);
    const saved = await saveAdminProduct(admin, input());
    expect(saved).toMatchObject({ ok: true, productId: P1, created: true });
    expect(await storefront(null)).toEqual([]);
    expect(await storefront(CUSTOMER)).toEqual([]);

    const list = await listAdminProducts(admin);
    expect(list.ok && list.products).toHaveLength(1);
    const adminRow = list.ok ? list.products[0] : null;
    expect(adminRow).toMatchObject({ id: P1, status: "draft", sellerName: "Real shop", categorySlug: "hoodie" });
    expect(adminRow?.variants.map((v) => [v.size, v.priceToman, v.quantity])).toEqual(expect.arrayContaining([["M", 890_000, 5], ["L", 950_000, 0]]));

    expect(await setAdminProductStatus(admin, P1, "open")).toMatchObject({ ok: true });
    const visible = await storefront(null); // anonymous visitor
    expect(visible).toHaveLength(1);
    const p = visible[0];
    expect(p.id).toBe(P1);
    expect(p.nameFa).toBe("هودی رفت‌وبرگشت");
    expect(p.variants?.map((v) => [v.id, v.size, v.price, v.available]).sort()).toEqual(
      (adminRow!.variants.map((v) => [v.id, v.size, v.priceToman, Math.max(0, v.quantity - v.reserved)]) as unknown[][]).sort(),
    );
    expect(p.price).toBe(890_000);
  });

  it("an edit through the admin layer (price, stock, new variant, image upload) is what the storefront shows next", async () => {
    const admin = client(ADMIN);
    const cur = (await listAdminProducts(admin)) as { ok: true; products: import("@/lib/admin-products-model").AdminProduct[] };
    const m = cur.products[0].variants.find((v) => v.size === "M")!;
    const r = await saveAdminProduct(admin, input({ status: "open", images: [{ kind: "new", blob: png, mime: "image/png" }], variants: [{ id: m.id, size: "M", color: "Black", priceToman: 800_000, compareAtToman: 890_000, quantity: 7 }, { size: "XL", color: "Black", priceToman: 990_000, quantity: 2 }] }));
    expect(r).toMatchObject({ ok: true, created: false });
    expect(objects.size).toBe(1);
    const [p] = await storefront(null);
    expect(p.variants?.map((v) => [v.size, v.price, v.available])).toEqual(expect.arrayContaining([["M", 800_000, 7], ["XL", 990_000, 2]]));
    expect(p.variants?.some((v) => v.size === "L")).toBe(false); // removed from the form -> gone
    expect(p.images[0]).toMatch(/\/product-images\/products\/.+\.png$/);
    // replacing the image deletes the old object after the commit (no orphan)
    expect(await saveAdminProduct(admin, input({ status: "open", images: [{ kind: "new", blob: png, mime: "image/png" }], variants: [{ size: "M", color: "Black", priceToman: 800_000, quantity: 7 }] }))).toMatchObject({ ok: true });
    expect(objects.size).toBe(1);
    expect((await db.query<{ n: number }>("select count(*)::int n from public.product_images where product_id = '" + P1 + "'")).rows[0].n).toBe(1);
  });

  it("a product of a PENDING seller can be saved as draft but cannot be published (approval rule kept); it never reaches the storefront", async () => {
    const admin = client(ADMIN);
    expect(await saveAdminProduct(admin, input({ id: P2, sellerId: SHOP_PENDING, status: "open" }))).toMatchObject({ ok: false, kind: "validation" });
    expect(await saveAdminProduct(admin, input({ id: P2, sellerId: SHOP_PENDING, status: "draft" }))).toMatchObject({ ok: true });
    expect(await setAdminProductStatus(admin, P2, "open")).toMatchObject({ ok: false });
    expect((await storefront(null)).map((x) => x.id)).toEqual([P1]);
  });

  it("closing a product removes it from the storefront; a failed save (invalid server-side) leaves the database and storefront unchanged and uploads nothing", async () => {
    const admin = client(ADMIN);
    const before = objects.size;
    const bad = await saveAdminProduct(admin, input({ status: "open", images: [{ kind: "new", blob: png, mime: "image/png" }], variants: [{ size: "M", color: "Black", priceToman: 800_000, quantity: 7 }], sellerId: SHOP_PENDING }));
    expect(bad).toMatchObject({ ok: false }); // seller of an existing product cannot change
    expect(objects.size).toBe(before); // uploaded object cleaned up
    expect((await storefront(null))[0].price).toBe(800_000);
    expect(await setAdminProductStatus(admin, P1, "closed")).toMatchObject({ ok: true });
    expect(await storefront(null)).toEqual([]);
  });

  it("delete: a never-ordered product is removed completely (and its image object); the storefront and admin list agree", async () => {
    const admin = client(ADMIN);
    expect(await deleteAdminProduct(admin, P1)).toMatchObject({ ok: true, result: "deleted" });
    expect(objects.size).toBe(0);
    const list = await listAdminProducts(admin);
    expect(list.ok && list.products.map((p) => p.id)).toEqual([P2]);
    expect(await deleteAdminProduct(admin, P1)).toMatchObject({ ok: false, kind: "notfound" });
  });
});
