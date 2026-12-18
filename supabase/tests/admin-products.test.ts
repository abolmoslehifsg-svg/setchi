/**
 * Phase 12 SQL tests for the admin product functions (migration 20261223_admin_products.sql).
 * PGlite = Postgres 17 in WASM with hand-made anon/authenticated roles and a fake auth.uid() — NOT a Supabase project.
 * A FAKE `storage` schema (buckets/objects with RLS) is created so the bucket + policy part of the migration can be exercised;
 * the real Supabase Storage service, its API and its policy evaluation were NOT tested.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const sql = (f: string) => readFileSync(resolve(__dirname, "..", f), "utf8");
const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ADMIN = U(1), CUSTOMER = U(2), OWNER = U(4), PENDING_OWNER = U(5), OTHER_OWNER = U(6);
const SHOP = U(101), SHOP_PENDING = U(102), SHOP_2 = U(103);
const P1 = U(501), P2 = U(502), P3 = U(503), P4 = U(504), P5 = U(505);
const IMG = (pid: string, n = 1) => `products/${pid}/${U(9000 + n)}.jpg`;

let db: PGlite;
async function as<T = Record<string, unknown>>(uid: string | null, query: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  await db.exec(`set role ${uid ? "authenticated" : "anon"};`);
  try { return (await db.query<T>(query)).rows; } finally { await db.exec("reset role;"); }
}
const service = async <T = Record<string, unknown>>(q: string) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(q)).rows;
};
const lit = (o: unknown) => `$j$${JSON.stringify(o)}$j$::jsonb`;
type Res = { product_id: string; created: boolean; status: string; removed_image_paths: string[]; deactivated_variants: number };
const save = async (uid: string | null, p: unknown) => (await as<{ r: Res }>(uid, `select public.admin_save_product(${lit(p)}) as r`))[0].r;
const variant = (size: string, color: string, price = 8_900_000, quantity = 5, extra: Record<string, unknown> = {}) => ({ size, color, price_irr: price, quantity, ...extra });
const base = (over: Record<string, unknown> = {}) => ({
  id: P1, seller_id: SHOP, category_slug: "hoodie", title: "Hoodie", title_fa: "هودی تست", description_fa: "توضیح", status: "draft",
  tags: ["a", " b "], images: [], variants: [variant("M", "Black"), variant("L", "Black", 9_500_000, 2)], ...over,
});
const count = async (t: string, where = "true") => Number((await service<{ n: string }>(`select count(*) n from public.${t} where ${where}`))[0].n);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
    -- FAKE storage schema (shape of Supabase Storage's tables), only to exercise bucket config + policies
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
    alter table storage.objects enable row level security;`);
  await db.exec(sql("schema.sql").replace(/create extension if not exists "pgcrypto";/, ""));
  await db.exec(sql("rls.sql"));
  await db.exec(sql("commerce.sql"));
  for (const m of ["20261217_catalog_import", "20261218_storefront_read_policies", "20261219_inventory_stock_view", "20261220_search_products", "20261221_integrity_hardening", "20261222_search_indexes", "20261223_admin_products"]) {
    await db.exec(sql(`migrations/${m}.sql`));
  }
  await db.exec(`
    grant usage on schema public to anon, authenticated; grant usage on schema storage to anon, authenticated;
    grant select, insert, update, delete on all tables in schema public to anon, authenticated;
    grant select, insert, update, delete on all tables in schema storage to anon, authenticated;
    grant execute on all functions in schema public to anon, authenticated;`);
  await db.exec(sql("rls.sql").slice(sql("rls.sql").indexOf("revoke select on public.sellers")));
  await db.exec(sql("commerce.sql").slice(sql("commerce.sql").indexOf("-- ---------- grants ----------")));
  await db.exec(`revoke all on function public._release_reservation(uuid), public._seller_order_for_caller(uuid), public.new_order_code() from anon, authenticated, public;
    revoke all on function public.import_sample_catalog(uuid, jsonb, public.product_status), public.set_sample_catalog_status(uuid, public.product_status) from public, anon, authenticated;`);
  // the blanket grant above overrode the migration's grants: re-apply them exactly as written in the migration
  const mig = sql("migrations/20261223_admin_products.sql");
  await db.exec(mig.slice(mig.indexOf("-- ---------- grants ----------"), mig.indexOf("-- ---------- Storage bucket")));

  for (const [id, role] of [[ADMIN, "admin"], [CUSTOMER, "customer"], [OWNER, "seller"], [PENDING_OWNER, "seller"], [OTHER_OWNER, "seller"]] as const) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev');
      insert into public.profiles (id, role) values ('${id}', '${role}') on conflict (id) do update set role = excluded.role;`);
  }
  await db.exec(`insert into public.sellers (id, owner_id, shop_name, slug, status) values
    ('${SHOP}', '${OWNER}', 'Real shop', 'real', 'approved'), ('${SHOP_PENDING}', '${PENDING_OWNER}', 'Pending', 'pend', 'pending'),
    ('${SHOP_2}', '${OTHER_OWNER}', 'Other shop', 'other', 'approved');
    insert into public.categories (slug, name_fa) values ('hoodie', 'هودی'), ('pants', 'شلوار');
    update public.platform_settings set value_bigint = 0 where key = 'shipping_fee_per_seller_irr';`);
});

describe("authorization: only a database admin can call the admin functions", () => {
  const calls = [
    `public.admin_save_product(${lit(base())})`,
    `public.admin_set_product_status('${P1}', 'active')`,
    `public.admin_delete_product('${P1}')`,
    `public.admin_bulk_price(null, 'discount', 10)`,
    `public.admin_list_orphan_images()`,
  ];
  it("anon has no EXECUTE at all (permission denied)", async () => {
    for (const c of calls) await expect(as(null, `select ${c}`), c).rejects.toThrow(/permission denied/);
  });
  it("a customer and a seller (authenticated, but not admin) get 'admin access required'", async () => {
    for (const uid of [CUSTOMER, OWNER, PENDING_OWNER]) for (const c of calls) await expect(as(uid, `select ${c}`), `${uid} ${c}`).rejects.toThrow(/admin access required/);
    expect(await count("products")).toBe(0);
  });
  it("user_metadata cannot make someone an admin (the role comes from profiles)", async () => {
    await service(`update auth.users set raw_user_meta_data = '{"role":"admin"}' where id = '${CUSTOMER}'`);
    await expect(save(CUSTOMER, base())).rejects.toThrow(/admin access required/);
  });
  it("a role downgrade takes effect immediately (no cached privilege)", async () => {
    await service(`update public.profiles set role = 'admin' where id = '${CUSTOMER}'`);
    expect((await save(CUSTOMER, base({ id: P3, title_fa: "موقت" }))).created).toBe(true);
    await service(`update public.profiles set role = 'customer' where id = '${CUSTOMER}'`);
    await expect(save(CUSTOMER, base({ id: P3 }))).rejects.toThrow(/admin access required/);
    await service(`delete from public.products where id = '${P3}'`);
  });
  it("direct table writes by non-admins are refused by RLS (the RPC is not the only gate)", async () => {
    await save(ADMIN, base());
    const ins = (uid: string | null, q: string) => as(uid, q);
    await expect(ins(CUSTOMER, `insert into public.products (seller_id, title, title_fa) values ('${SHOP}', 'x', 'x')`)).rejects.toThrow(/row-level security/);
    await expect(ins(null, `insert into public.products (seller_id, title, title_fa) values ('${SHOP}', 'x', 'x')`)).rejects.toThrow(/permission denied|row-level security/);
    // a seller cannot write into ANOTHER seller's product (here: admin-created product of SHOP, written by SHOP_2's owner)
    expect(await as(OTHER_OWNER, `update public.products set title_fa = 'hacked' where id = '${P1}' returning id`)).toHaveLength(0);
    expect(await as(OTHER_OWNER, `update public.product_variants set price = 1 where product_id = '${P1}' returning id`)).toHaveLength(0);
    expect(await as(OTHER_OWNER, `update public.inventory set quantity = 999 where variant_id in (select id from public.product_variants where product_id = '${P1}') returning variant_id`)).toHaveLength(0);
    expect(await as(CUSTOMER, `delete from public.products where id = '${P1}' returning id`)).toHaveLength(0);
    expect((await service<{ title_fa: string }>(`select title_fa from public.products where id = '${P1}'`))[0].title_fa).toBe("هودی تست");
  });
});

describe("admin_save_product: create, consistency, idempotency", () => {
  it("creates product + variants + inventory + images, all tied to the same product, atomically", async () => {
    await service(`delete from public.products where id = '${P1}'`);
    const r = await save(ADMIN, base({ images: [{ url: "https://x.test/a.jpg", storage_path: IMG(P1) }, { url: "https://x.test/b.jpg" }] }));
    expect(r).toMatchObject({ product_id: P1, created: true, status: "draft", removed_image_paths: [] });
    const p = (await service<{ seller_id: string; status: string; tags: string[]; category_id: string }>(`select * from public.products where id = '${P1}'`))[0];
    expect(p.seller_id).toBe(SHOP);
    expect(p.tags).toEqual(["a", "b"]);
    const vs = await service<{ id: string; size: string; color: string; price: string; sku: string; quantity: number; reserved: number }>(
      `select v.id, v.size, v.color, v.price, v.sku, i.quantity, i.reserved from public.product_variants v join public.inventory i on i.variant_id = v.id where v.product_id = '${P1}' order by v.size`);
    expect(vs.map((v) => [v.size, v.color, Number(v.price), v.quantity, v.reserved])).toEqual([["L", "Black", 9_500_000, 2, 0], ["M", "Black", 8_900_000, 5, 0]]);
    expect(new Set(vs.map((v) => v.sku)).size).toBe(2);
    expect(await count("inventory", `variant_id in (select id from public.product_variants where product_id <> '${P1}')`)).toBe(0); // no stray inventory
    const imgs = await service<{ url: string; storage_path: string | null; sort_order: number }>(`select url, storage_path, sort_order from public.product_images where product_id = '${P1}' order by sort_order`);
    expect(imgs.map((i) => [i.url, i.storage_path, i.sort_order])).toEqual([["https://x.test/a.jpg", IMG(P1), 0], ["https://x.test/b.jpg", null, 1]]);
    expect(await count("audit_logs", `action = 'product.create' and entity_id = '${P1}' and actor_id = '${ADMIN}'`)).toBeGreaterThanOrEqual(1);
  });
  it("submitting the same payload twice does NOT duplicate anything (same id, variants matched by size/colour)", async () => {
    const before = { p: await count("products"), v: await count("product_variants"), i: await count("inventory") };
    const r = await save(ADMIN, base({ images: [{ url: "https://x.test/a.jpg", storage_path: IMG(P1) }, { url: "https://x.test/b.jpg" }] }));
    expect(r.created).toBe(false);
    expect({ p: await count("products"), v: await count("product_variants"), i: await count("inventory") }).toEqual(before);
  });
  it("a draft is invisible to the public; publishing makes it visible exactly under the existing rules", async () => {
    const seen = async (uid: string | null) => (await as(uid, `select id from public.products where id = '${P1}'`)).length;
    expect(await seen(null)).toBe(0); expect(await seen(CUSTOMER)).toBe(0); expect(await seen(ADMIN)).toBe(1); expect(await seen(OWNER)).toBe(1);
    await as(ADMIN, `select public.admin_set_product_status('${P1}', 'active')`);
    expect(await seen(null)).toBe(1); expect(await seen(CUSTOMER)).toBe(1);
    expect(await as(null, `select variant_id from public.storefront_stock where product_id = '${P1}'`)).toHaveLength(2);
    expect(await as(null, `select product_id from public.search_storefront_products('هودی', null, null, null, null, null, 12, 0)`)).toEqual([{ product_id: P1 }]);
    await as(ADMIN, `select public.admin_set_product_status('${P1}', 'inactive')`);
    expect(await seen(null)).toBe(0);
  });
  it("seller approval still rules: a product of a pending seller can be a draft but never 'active'", async () => {
    await save(ADMIN, base({ id: P2, seller_id: SHOP_PENDING, status: "draft" }));
    await expect(save(ADMIN, base({ id: P2, seller_id: SHOP_PENDING, status: "active" }))).rejects.toThrow(/تأییدنشده/);
    await expect(as(ADMIN, `select public.admin_set_product_status('${P2}', 'active')`)).rejects.toThrow(/تأییدنشده/);
    expect((await service<{ status: string }>(`select status from public.products where id = '${P2}'`))[0].status).toBe("draft");
    await service(`update public.sellers set status = 'suspended' where id = '${SHOP}'`);
    await as(ADMIN, `select public.admin_set_product_status('${P1}', 'inactive')`);
    await expect(as(ADMIN, `select public.admin_set_product_status('${P1}', 'active')`)).rejects.toThrow(/تأییدنشده/);
    await service(`update public.sellers set status = 'approved' where id = '${SHOP}'`);
  });
  it("the seller of an existing product cannot be changed", async () => {
    await expect(save(ADMIN, base({ seller_id: SHOP_2 }))).rejects.toThrow(/قابل تغییر نیست/);
  });
});

describe("admin_save_product: validation (every failure leaves the database unchanged)", () => {
  const bad = async (over: Record<string, unknown>, re: RegExp) => {
    const before = { p: await count("products"), v: await count("product_variants"), i: await count("inventory"), im: await count("product_images") };
    await expect(save(ADMIN, base({ id: U(777), ...over }))).rejects.toThrow(re);
    expect({ p: await count("products"), v: await count("product_variants"), i: await count("inventory"), im: await count("product_images") }).toEqual(before);
  };
  it("rejects bad names, status, seller, category, tags", async () => {
    await bad({ title_fa: " a " }, /نام فارسی/);
    await bad({ title_fa: "x".repeat(121) }, /نام فارسی/);
    await bad({ description_fa: "x".repeat(2001) }, /توضیحات/);
    await bad({ status: "published" }, /وضعیت نامعتبر/);
    await bad({ seller_id: U(998) }, /فروشنده پیدا نشد/);
    await bad({ seller_id: "not-a-uuid" }, /فروشنده پیدا نشد/);
    await bad({ category_slug: "nope" }, /دسته پیدا نشد/);
    await bad({ tags: Array.from({ length: 21 }, (_, i) => `t${i}`) }, /tags/);
    await bad({ tags: ["x".repeat(41)] }, /برچسب/);
  });
  it("rejects bad variants: price/quantity/size/colour/duplicates/compare-at, none or too many", async () => {
    await bad({ variants: [] }, /تعداد واریانت/);
    await bad({ variants: [variant("M", "Black", 0)] }, /قیمت واریانت/);
    await bad({ variants: [variant("M", "Black", -5)] }, /قیمت واریانت/);
    await bad({ variants: [variant("M", "Black", 9007199254740992)] }, /قیمت واریانت/);
    await bad({ variants: [{ size: "M", color: "Black", price_irr: "abc", quantity: 1 }] }, /قیمت واریانت/);
    await bad({ variants: [variant("M", "Black", 1_000_005, 1)] }, /قیمت واریانت/); // not a whole toman: the storefront could not show it
    await bad({ variants: [variant("M", "Black", 100, -1)] }, /موجودی/);
    await bad({ variants: [variant("M", "Black", 100, 1.5)] }, /موجودی/);
    await bad({ variants: [variant("M", "Black", 100, 1_000_001)] }, /موجودی/);
    await bad({ variants: [variant(" ", "Black")] }, /سایز/);
    await bad({ variants: [variant("M", "")] }, /رنگ/);
    await bad({ variants: [variant("M", "Black"), variant("m", "BLACK")] }, /تکراری/);
    await bad({ variants: [variant("M", "Black", 100, 1, { compare_at_price_irr: 50 })] }, /قبل از تخفیف/);
    await bad({ variants: Array.from({ length: 101 }, (_, i) => variant(`S${i}`, "Black")) }, /تعداد واریانت/);
    await bad({ status: "active", variants: [variant("M", "Black", 100, 1, { is_active: false })] }, /حداقل یک واریانت فعال/);
  });
  it("rejects bad images: non-https url, javascript:, another product's storage path, wrong extension, more than 8", async () => {
    await bad({ images: [{ url: "javascript:alert(1)" }] }, /نشانی عکس/);
    await bad({ images: [{ url: "http://x.test/a.jpg" }] }, /نشانی عکس/);
    await bad({ images: [{ url: "https://x.test/a.jpg", storage_path: IMG(P2) }] }, /مسیر فایل/);
    await bad({ images: [{ url: "https://x.test/a.jpg", storage_path: `products/${U(777)}/${U(1)}.gif` }] }, /مسیر فایل/);
    await bad({ images: Array.from({ length: 9 }, (_, i) => ({ url: `https://x.test/${i}.jpg` })) }, /۸ عکس/);
  });
});

describe("admin_save_product: update, variant removal, inventory rules", () => {
  it("updates fields, adds a variant, removes an unreferenced one (deleted with its inventory) and reports removed image paths", async () => {
    await save(ADMIN, base({ images: [{ url: "https://x.test/a.jpg", storage_path: IMG(P1) }] }));
    const [m] = await service<{ id: string }>(`select id from public.product_variants where product_id = '${P1}' and size = 'M'`);
    const r = await save(ADMIN, base({ title_fa: "هودی ویرایش‌شده", status: "active", images: [{ url: "https://x.test/c.jpg" }],
      variants: [variant("M", "Black", 7_000_000, 9, { id: m.id, compare_at_price_irr: 8_000_000 }), variant("XL", "Olive", 9_900_000, 1)] }));
    expect(r.removed_image_paths).toEqual([IMG(P1)]);
    expect((await service<{ title_fa: string; status: string }>(`select title_fa, status from public.products where id = '${P1}'`))[0]).toEqual({ title_fa: "هودی ویرایش‌شده", status: "active" });
    const vs = await service<{ size: string; price: string; compare_at_price: string | null; quantity: number }>(
      `select v.size, v.price, v.compare_at_price, i.quantity from public.product_variants v join public.inventory i on i.variant_id = v.id where v.product_id = '${P1}' order by v.size`);
    expect(vs.map((v) => [v.size, Number(v.price), v.compare_at_price && Number(v.compare_at_price), v.quantity])).toEqual([["M", 7_000_000, 8_000_000, 9], ["XL", 9_900_000, null, 1]]);
    expect(await count("inventory", `variant_id not in (select id from public.product_variants)`)).toBe(0); // no orphan inventory
  });
  it("a variant id from another product is refused", async () => {
    const [other] = await service<{ id: string }>(`select v.id from public.product_variants v where v.product_id <> '${P1}' limit 1`).catch(() => []);
    await save(ADMIN, base({ id: P3, seller_id: SHOP_2 }));
    const [v3] = await service<{ id: string }>(`select id from public.product_variants where product_id = '${P3}' limit 1`);
    await expect(save(ADMIN, base({ variants: [variant("M", "Black", 100, 1, { id: v3.id })] }))).rejects.toThrow(/تعلق ندارد/);
    void other;
  });
});

describe("orders, reservations and history", () => {
  const addr = `'{"full_name":"A","phone":"09123456780","city":"Tehran","address_line":"Azadi st 1"}'::jsonb`;
  let vM: string;
  it("an admin-created, published product can really be bought (server pricing) and its reservation protects the stock", async () => {
    [{ id: vM }] = await service<{ id: string }>(`select id from public.product_variants where product_id = '${P1}' and size = 'M'`);
    const [o] = await as<{ order_id: string; subtotal: string }>(CUSTOMER, `select * from public.create_order(${addr}, '[{"variant_id":"${vM}","quantity":2}]'::jsonb, null, 'adm-key-1')`);
    expect(Number(o.subtotal)).toBe(14_000_000);
    expect((await service<{ reserved: number; quantity: number }>(`select reserved, quantity from public.inventory where variant_id = '${vM}'`))[0]).toEqual({ reserved: 2, quantity: 9 });
    // quantity below the reservation is refused with a readable message
    await expect(save(ADMIN, base({ status: "active", variants: [variant("M", "Black", 7_000_000, 1, { id: vM }), variant("XL", "Olive", 9_900_000, 1)] }))).rejects.toThrow(/کمتر از مقدار رزروشده/);
    // a product with an active reservation cannot be deleted
    await expect(as(ADMIN, `select public.admin_delete_product('${P1}')`)).rejects.toThrow(/فعال دارد/);
    // removing a reserved/ordered variant from the form hides it; the reservation itself stays untouched
    const hid = await save(ADMIN, base({ status: "active", variants: [variant("XL", "Olive", 9_900_000, 1)] }));
    expect(hid.deactivated_variants).toBe(1);
    expect((await service<{ reserved: number }>(`select reserved from public.inventory where variant_id = '${vM}'`))[0].reserved).toBe(2);
    await as(CUSTOMER, `select public.cancel_order('${o.order_id}')`);
  });
  it("a product that was ordered is ARCHIVED, never hard-deleted; order history stays intact and it can no longer be bought", async () => {
    const r = (await as<{ r: { result: string } }>(ADMIN, `select public.admin_delete_product('${P1}') as r`))[0].r;
    expect(r.result).toBe("archived");
    expect((await service<{ status: string }>(`select status from public.products where id = '${P1}'`))[0].status).toBe("inactive");
    expect(await count("product_variants", `product_id = '${P1}' and is_active`)).toBe(0);
    expect(await count("order_items", `variant_id = '${vM}'`)).toBeGreaterThan(0);
    await expect(as(CUSTOMER, `select * from public.create_order(${addr}, '[{"variant_id":"${vM}","quantity":1}]'::jsonb, null, 'adm-key-2')`)).rejects.toThrow(/unavailable/);
    expect(await as(null, `select id from public.products where id = '${P1}'`)).toHaveLength(0);
  });
  it("removing an ORDERED variant from the form hides it (is_active=false) instead of breaking history", async () => {
    await save(ADMIN, base({ status: "draft", variants: [variant("M", "Black", 7_000_000, 9, { id: vM }), variant("XL", "Olive", 9_900_000, 1)] }));
    await save(ADMIN, base({ status: "draft", variants: [variant("XL", "Olive", 9_900_000, 1)] }));
    const row = await service<{ is_active: boolean }>(`select is_active from public.product_variants where id = '${vM}'`);
    expect(row).toEqual([{ is_active: false }]);
  });
});

describe("admin_delete_product: unordered products are hard-deleted completely", () => {
  it("removes product, images, variants, inventory, cart rows and wishlist rows, and returns the Storage paths to delete", async () => {
    await save(ADMIN, base({ id: P4, seller_id: SHOP, status: "draft", images: [{ url: "https://x.test/a.jpg", storage_path: IMG(P4) }] }));
    const [v] = await service<{ id: string }>(`select id from public.product_variants where product_id = '${P4}' limit 1`);
    await db.exec(`insert into public.carts (user_id) values ('${CUSTOMER}') on conflict do nothing;
      insert into public.cart_items (cart_id, variant_id, quantity) select id, '${v.id}', 1 from public.carts where user_id = '${CUSTOMER}';
      insert into public.wishlists (user_id, product_id) values ('${CUSTOMER}', '${P4}')`);
    const r = (await as<{ r: { result: string; removed_image_paths: string[] } }>(ADMIN, `select public.admin_delete_product('${P4}') as r`))[0].r;
    expect(r).toMatchObject({ result: "deleted", removed_image_paths: [IMG(P4)] });
    for (const [t, w] of [["products", `id = '${P4}'`], ["product_variants", `product_id = '${P4}'`], ["product_images", `product_id = '${P4}'`], ["cart_items", `variant_id = '${v.id}'`], ["wishlists", `product_id = '${P4}'`]] as const) {
      expect(await count(t, w), t).toBe(0);
    }
    expect(await count("inventory", `variant_id = '${v.id}'`)).toBe(0);
    await expect(as(ADMIN, `select public.admin_delete_product('${P4}')`)).rejects.toThrow(/پیدا نشد/);
  });
});

describe("admin_bulk_price", () => {
  it("discount, clear and increase keep the 'was' price, respect the category and never go below 1", async () => {
    await save(ADMIN, base({ id: P5, seller_id: SHOP, category_slug: "pants", variants: [variant("M", "Navy", 1_000_000)] }));
    const price = async (pid: string) => {
      const r = (await service<{ price: number | string; compare_at_price: number | string | null }>(`select price, compare_at_price from public.product_variants where product_id = '${pid}' limit 1`))[0];
      return { price: String(r.price), compare_at_price: r.compare_at_price === null ? null : String(r.compare_at_price) };
    };
    await as(ADMIN, `select public.admin_bulk_price('pants', 'discount', 10)`);
    expect(await price(P5)).toEqual({ price: "900000", compare_at_price: "1000000" });
    expect((await price(P1)).compare_at_price).toBeNull(); // other category untouched
    await as(ADMIN, `select public.admin_bulk_price('pants', 'increase', 10)`);
    expect(await price(P5)).toEqual({ price: "990000", compare_at_price: "1100000" }); // discount ratio preserved
    await as(ADMIN, `select public.admin_bulk_price('pants', 'clear_discount', 0)`);
    expect(await price(P5)).toEqual({ price: "1100000", compare_at_price: null });
    for (const [m, p] of [["discount", 91], ["increase", 201], ["discount", -1], ["bogus", 5]] as const) await expect(as(ADMIN, `select public.admin_bulk_price(null, '${m}', ${p})`)).rejects.toThrow(/نامعتبر/);
    await expect(as(ADMIN, `select public.admin_bulk_price('nope', 'discount', 5)`)).rejects.toThrow(/دسته/);
    await expect(as(CUSTOMER, `select public.admin_bulk_price(null, 'discount', 5)`)).rejects.toThrow(/admin access required/);
  });
});

describe("Storage bucket and policies (against a FAKE storage schema)", () => {
  it("the bucket is public, 2 MB, images only", async () => {
    const [b] = await service<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'product-images'`);
    expect(b.public).toBe(true); expect(Number(b.file_size_limit)).toBe(2097152); expect(b.allowed_mime_types).toEqual(["image/jpeg", "image/png", "image/webp"]);
  });
  it("only an admin can write objects under products/; anon/customer/seller cannot; wrong folder refused", async () => {
    const ins = (uid: string | null, name: string) => as(uid, `insert into storage.objects (bucket_id, name) values ('product-images', '${name}') returning id`);
    for (const uid of [null, CUSTOMER, OWNER]) await expect(ins(uid, IMG(P1, 5))).rejects.toThrow(/row-level security|permission denied/);
    await expect(ins(ADMIN, `other/${U(1)}.jpg`)).rejects.toThrow(/row-level security/);
    await expect(as(ADMIN, `insert into storage.objects (bucket_id, name) values ('other-bucket', 'products/x.jpg')`)).rejects.toThrow();
    expect(await ins(ADMIN, IMG(P1, 5))).toHaveLength(1);
    expect(await ins(ADMIN, IMG(P1, 6))).toHaveLength(1);
  });
  it("only an admin can delete or list objects", async () => {
    expect(await as(CUSTOMER, `delete from storage.objects where bucket_id = 'product-images' returning id`)).toHaveLength(0);
    expect(await as(null, `select id from storage.objects`)).toHaveLength(0);
    expect(await as(ADMIN, `select id from storage.objects where bucket_id = 'product-images'`)).toHaveLength(2);
  });
  it("admin_list_orphan_images lists uploaded objects no product references, and not referenced ones", async () => {
    await save(ADMIN, base({ images: [{ url: "https://x.test/a.jpg", storage_path: IMG(P1, 5) }] }));
    const r = (await as<{ r: string[] }>(ADMIN, `select public.admin_list_orphan_images() as r`))[0].r;
    expect(r).toEqual([IMG(P1, 6)]);
    expect(await as(ADMIN, `delete from storage.objects where name = '${IMG(P1, 6)}' returning id`)).toHaveLength(1);
  });
});
