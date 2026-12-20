/**
 * SQL tests for migration 20261227_seller_system.sql (seller product workflow, review, seller-only order/stat reads, storage).
 * PGlite = Postgres 17 in WASM with hand-made anon/authenticated roles and a fake auth.uid() — NOT a Supabase project.
 * A FAKE storage schema is used for the policy part; the real Supabase Storage service / PostgREST were NOT tested.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const sql = (f: string) => readFileSync(resolve(__dirname, "..", f), "utf8");
const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ADMIN = U(1), CUSTOMER = U(2), SA = U(4), SB = U(5), PENDING = U(6), BUYER = U(7);
const SHOP_A = U(101), SHOP_B = U(102), SHOP_P = U(103);

let db: PGlite;
async function as<T = Record<string, unknown>>(uid: string | null, query: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  try { return (await db.query<T>(query)).rows; } finally { await db.exec("reset role;"); }
}
const service = async <T = Record<string, unknown>>(q: string) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(q)).rows;
};
const lit = (o: unknown) => `$j$${JSON.stringify(o)}$j$::jsonb`;
type Save = { product_id: string; created: boolean; status: string; removed_image_paths: string[]; needs_review: boolean };
const save = async (uid: string | null, p: unknown) => (await as<{ r: Save }>(uid, `select public.seller_save_product(${lit(p)}) as r`))[0].r;
const v = (size: string, color: string, price = 8_900_000, quantity = 5, extra: Record<string, unknown> = {}) => ({ size, color, price_irr: price, quantity, ...extra });
const img = (shop: string, n = 1) => ({ url: `https://x.test/${n}.jpg`, storage_path: `sellers/${shop}/${U(9000 + n)}.jpg` });
const prod = (shop: string, over: Record<string, unknown> = {}) => ({
  title_fa: "هودی تست", category_slug: "hoodie", images: [img(shop)], variants: [v("M", "Black"), v("L", "Black", 9_500_000, 2)], ...over,
});
const statusOf = async (id: string) => (await service<{ status: string }>(`select status from public.products where id = '${id}'`))[0].status;

let PA1 = "", PB1 = "";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
    alter table storage.objects enable row level security;`);
  await db.exec(sql("schema.sql").replace(/create extension if not exists "pgcrypto";/, ""));
  await db.exec(sql("rls.sql"));
  await db.exec(sql("commerce.sql"));
  for (const m of ["20261217_catalog_import", "20261218_storefront_read_policies", "20261219_inventory_stock_view", "20261220_search_products", "20261221_integrity_hardening", "20261222_search_indexes", "20261223_admin_products", "20261227_seller_system"]) {
    await db.exec(sql(`migrations/${m}.sql`));
  }
  await db.exec(`
    grant usage on schema public to anon, authenticated; grant usage on schema storage to anon, authenticated;
    grant select, insert, update, delete on all tables in schema public to anon, authenticated;
    grant select, insert, update, delete on all tables in schema storage to anon, authenticated;
    grant execute on all functions in schema public to anon, authenticated;`);
  await db.exec(sql("rls.sql").slice(sql("rls.sql").indexOf("revoke select on public.sellers")));
  await db.exec(sql("commerce.sql").slice(sql("commerce.sql").indexOf("-- ---------- grants ----------")));
  // re-apply the grants of the migrations exactly as written (the blanket grant above overrode them)
  for (const [f, from, to] of [["migrations/20261223_admin_products.sql", "-- ---------- grants ----------", "-- ---------- Storage bucket"], ["migrations/20261227_seller_system.sql", "-- ---------- grants ----------", "-- ---------- Storage:"]] as const) {
    const m = sql(f); await db.exec(m.slice(m.indexOf(from), m.indexOf(to)));
  }
  await db.exec(`revoke all on function public._seller_ctx(), public._release_reservation(uuid), public._seller_order_for_caller(uuid), public.new_order_code() from anon, authenticated, public;
    grant execute on function public.my_approved_seller_id() to authenticated; revoke execute on function public.my_approved_seller_id() from anon;`);

  for (const [id, role] of [[ADMIN, "admin"], [CUSTOMER, "customer"], [SA, "seller"], [SB, "seller"], [PENDING, "seller"], [BUYER, "customer"]] as const) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev');
      insert into public.profiles (id, role) values ('${id}', '${role}') on conflict (id) do update set role = excluded.role;`);
  }
  await db.exec(`insert into public.sellers (id, owner_id, shop_name, slug, status, commission_pct) values
    ('${SHOP_A}', '${SA}', 'A', 'a', 'approved', 10), ('${SHOP_B}', '${SB}', 'B', 'b', 'approved', 10), ('${SHOP_P}', '${PENDING}', 'P', 'p', 'pending', 10);
    insert into public.categories (slug, name_fa) values ('hoodie', 'هودی');
    update public.platform_settings set value_bigint = 0 where key = 'shipping_fee_per_seller_irr';`);
});

describe("access: who can call the seller functions", () => {
  const calls = [`public.seller_save_product(${lit(prod(SHOP_A))})`, `public.seller_list_products()`, `public.seller_dashboard_stats()`, `public.seller_list_orders()`];
  it("anon has no EXECUTE", async () => {
    for (const c of calls) await expect(as(null, `select ${c}`), c).rejects.toThrow(/permission denied/);
  });
  it("customers, admins, pending sellers and banned sellers are refused (approved seller account required)", async () => {
    for (const uid of [CUSTOMER, ADMIN, PENDING]) for (const c of calls) await expect(as(uid, `select ${c}`), `${uid} ${c}`).rejects.toThrow(/approved seller account required/);
    await service(`update public.profiles set is_banned = true where id = '${SB}'`);
    await expect(save(SB, prod(SHOP_B))).rejects.toThrow(/approved seller account required/);
    await service(`update public.profiles set is_banned = false where id = '${SB}'`);
  });
  it("the seller role in user metadata does not matter (the shop row decides)", async () => {
    await service(`update auth.users set raw_user_meta_data = '{"role":"seller"}' where id = '${CUSTOMER}'`);
    await expect(save(CUSTOMER, prod(SHOP_A))).rejects.toThrow(/approved seller account required/);
  });
});

describe("product creation + workflow", () => {
  it("creates a draft with variants, stock and images atomically, owned by the caller's shop", async () => {
    const r = await save(SA, prod(SHOP_A));
    PA1 = r.product_id;
    expect(r).toMatchObject({ created: true, status: "draft", needs_review: false });
    const p = (await service<{ seller_id: string }>(`select seller_id from public.products where id = '${PA1}'`))[0];
    expect(p.seller_id).toBe(SHOP_A);
    const vs = await service<{ size: string; price: string; quantity: number }>(`select v.size, v.price, i.quantity from public.product_variants v join public.inventory i on i.variant_id = v.id where v.product_id = '${PA1}' order by v.size`);
    expect(vs.map((x) => [x.size, Number(x.price), x.quantity])).toEqual([["L", 9_500_000, 2], ["M", 8_900_000, 5]]);
  });
  it("a payload can not name another seller", async () => {
    await expect(save(SA, { ...prod(SHOP_A), seller_id: SHOP_B })).rejects.toThrow(/does not belong to the caller/);
  });
  it("rejects invalid prices / stock / duplicates / foreign image paths before writing anything", async () => {
    const n = async () => Number((await service<{ n: string }>(`select count(*) n from public.products`))[0].n);
    const before = await n();
    await expect(save(SA, prod(SHOP_A, { variants: [v("M", "Black", -10)] }))).rejects.toThrow(/نامعتبر/);
    await expect(save(SA, prod(SHOP_A, { variants: [v("M", "Black", 0)] }))).rejects.toThrow(/نامعتبر/);
    await expect(save(SA, prod(SHOP_A, { variants: [v("M", "Black", 8_900_001)] }))).rejects.toThrow(/نامعتبر/);
    await expect(save(SA, prod(SHOP_A, { variants: [v("M", "Black", 8_900_000, -1)] }))).rejects.toThrow(/نامعتبر/);
    await expect(save(SA, prod(SHOP_A, { variants: [v("M", "Black"), v("m", "black")] }))).rejects.toThrow(/تکراری/);
    await expect(save(SA, prod(SHOP_A, { variants: [v("M", "Black", 100, 1, { compare_at_price_irr: 50 })] }))).rejects.toThrow(/قبل از تخفیف/);
    await expect(save(SA, prod(SHOP_A, { images: [img(SHOP_B)] }))).rejects.toThrow(/پوشه‌ی همین فروشنده/);
    await expect(save(SA, prod(SHOP_A, { images: [{ url: "https://x.test/a.jpg", storage_path: `sellers/${SHOP_A}/../${SHOP_B}/x.jpg` }] }))).rejects.toThrow(/پوشه/);
    expect(await n()).toBe(before);
  });
  it("submitting needs a category, an image and an active variant; then it becomes pending_review (never active)", async () => {
    await expect(save(SA, { ...prod(SHOP_A, { images: [] }), id: PA1, submit: true })).rejects.toThrow(/عکس/);
    await expect(save(SA, { ...prod(SHOP_A, { category_slug: null }), id: PA1, submit: true })).rejects.toThrow(/دسته/);
    const r = await save(SA, { ...prod(SHOP_A), id: PA1, submit: true });
    expect(r).toMatchObject({ status: "pending_review", needs_review: true });
  });
  it("a seller can not approve: direct status writes, RPC and review function are all refused", async () => {
    await expect(as(SA, `update public.products set status = 'active' where id = '${PA1}'`)).rejects.toThrow();
    await expect(as(SA, `insert into public.products (seller_id, title, title_fa, status) values ('${SHOP_A}', 'x', 'x', 'active')`)).rejects.toThrow();
    await expect(as(SA, `select public.admin_review_product('${PA1}', true)`)).rejects.toThrow(/admin access required/);
    await expect(as(SA, `select public.admin_set_product_status('${PA1}', 'active')`)).rejects.toThrow(/admin access required/);
    expect(await statusOf(PA1)).toBe("pending_review");
  });
  it("a seller can not edit review_note or ownership with direct writes", async () => {
    await expect(as(SA, `update public.products set review_note = 'ok' where id = '${PA1}'`)).rejects.toThrow(/review_note/);
    await expect(as(SA, `update public.products set seller_id = '${SHOP_B}' where id = '${PA1}'`)).rejects.toThrow();
    expect((await service<{ seller_id: string }>(`select seller_id from public.products where id = '${PA1}'`))[0].seller_id).toBe(SHOP_A);
  });
  it("admin rejection needs a reason; the seller sees it, edits and resubmits", async () => {
    await expect(as(ADMIN, `select public.admin_review_product('${PA1}', false, '')`)).rejects.toThrow(/دلیل رد/);
    await as(ADMIN, `select public.admin_review_product('${PA1}', false, 'عکس واضح نیست')`);
    const row = (await as<{ rows: { id: string; status: string; review_note: string }[] }>(SA, `select public.seller_list_products() -> 'rows' as rows`))[0].rows[0];
    expect(row).toMatchObject({ id: PA1, status: "rejected", review_note: "عکس واضح نیست" });
    const r = await save(SA, { ...prod(SHOP_A, { title_fa: "هودی اصلاح‌شده" }), id: PA1 }); // save without submit keeps it rejected
    expect(r.status).toBe("rejected");
    const r2 = await save(SA, { ...prod(SHOP_A, { title_fa: "هودی اصلاح‌شده" }), id: PA1, submit: true });
    expect(r2.status).toBe("pending_review");
    expect((await service<{ review_note: string | null }>(`select review_note from public.products where id = '${PA1}'`))[0].review_note).toBeNull();
  });
  it("admin approval makes it active; only pending_review products can be reviewed", async () => {
    await as(ADMIN, `select public.admin_review_product('${PA1}', true)`);
    expect(await statusOf(PA1)).toBe("active");
    await expect(as(ADMIN, `select public.admin_review_product('${PA1}', true)`)).rejects.toThrow(/در انتظار بازبینی/);
  });
});

describe("editing a LIVE product", () => {
  it("stock changes keep it active; price / title / image changes send it back to review", async () => {
    const stock = await save(SA, { ...prod(SHOP_A, { title_fa: "هودی اصلاح‌شده", variants: [v("M", "Black", 8_900_000, 9), v("L", "Black", 9_500_000, 2)] }), id: PA1 });
    expect(stock).toMatchObject({ status: "active", needs_review: false });
    const price = await save(SA, { ...prod(SHOP_A, { title_fa: "هودی اصلاح‌شده", variants: [v("M", "Black", 7_000_000, 9), v("L", "Black", 9_500_000, 2)] }), id: PA1 });
    expect(price.status).toBe("pending_review");
    await as(ADMIN, `select public.admin_review_product('${PA1}', true)`);
    expect((await save(SA, { ...prod(SHOP_A, { title_fa: "نام جدید", variants: [v("M", "Black", 7_000_000, 9), v("L", "Black", 9_500_000, 2)] }), id: PA1 })).status).toBe("pending_review");
    await as(ADMIN, `select public.admin_review_product('${PA1}', true)`);
    expect((await save(SA, { ...prod(SHOP_A, { title_fa: "نام جدید", images: [img(SHOP_A, 2)], variants: [v("M", "Black", 7_000_000, 9), v("L", "Black", 9_500_000, 2)] }), id: PA1 })).status).toBe("pending_review");
    await as(ADMIN, `select public.admin_review_product('${PA1}', true)`);
  });
  it("direct table writes can not bypass review either (price, images, identity of an active product)", async () => {
    await as(SA, `update public.product_variants set price = 100 where product_id = '${PA1}' and size = 'M'`);
    expect(await statusOf(PA1)).toBe("pending_review");
    await as(ADMIN, `select public.admin_review_product('${PA1}', true)`);
    await as(SA, `update public.products set title_fa = 'hacked title' where id = '${PA1}'`);
    expect(await statusOf(PA1)).toBe("pending_review");
    await as(ADMIN, `select public.admin_review_product('${PA1}', true)`);
    await as(SA, `insert into public.product_images (product_id, url) values ('${PA1}', 'https://x.test/z.jpg')`);
    expect(await statusOf(PA1)).toBe("pending_review");
    await as(ADMIN, `select public.admin_review_product('${PA1}', true)`);
    // stock edits stay free
    await as(SA, `update public.inventory set quantity = 50 where variant_id in (select id from public.product_variants where product_id = '${PA1}' and size = 'M')`);
    expect(await statusOf(PA1)).toBe("active");
  });
  it("stock can never go below the reserved amount", async () => {
    const [vr] = await service<{ id: string }>(`select id from public.product_variants where product_id = '${PA1}' and size = 'L'`);
    await service(`update public.inventory set reserved = 2 where variant_id = '${vr.id}'`);
    await expect(save(SA, { ...prod(SHOP_A, { title_fa: "نام جدید", images: [img(SHOP_A, 2)], variants: [v("M", "Black", 100, 9), v("L", "Black", 9_500_000, 1)] }), id: PA1 })).rejects.toThrow(/رزروشده/);
    await service(`update public.inventory set reserved = 0 where variant_id = '${vr.id}'`);
  });
  it("variants left out of the payload are deactivated, not deleted", async () => {
    // normalise the product first (earlier tests tampered with it through direct writes), then approve
    await save(SA, { ...prod(SHOP_A, { title_fa: "نام جدید", images: [img(SHOP_A, 2)], variants: [v("M", "Black", 100, 9), v("L", "Black", 9_500_000, 2)] }), id: PA1 });
    await as(ADMIN, `select public.admin_review_product('${PA1}', true)`);
    const r = await save(SA, { ...prod(SHOP_A, { title_fa: "نام جدید", images: [img(SHOP_A, 2)], variants: [v("M", "Black", 100, 9)] }), id: PA1 });
    expect(r.status).toBe("active");
    const vs = await service<{ size: string; is_active: boolean }>(`select size, is_active from public.product_variants where product_id = '${PA1}' order by size`);
    expect(vs).toEqual([{ size: "L", is_active: false }, { size: "M", is_active: true }]);
  });
  it("returns the storage paths that are no longer referenced (for client cleanup)", async () => {
    const r = await save(SA, { ...prod(SHOP_A, { title_fa: "نام جدید", images: [img(SHOP_A, 3)], variants: [v("M", "Black", 100, 9)] }), id: PA1 });
    expect(r.removed_image_paths).toEqual([img(SHOP_A, 2).storage_path]);
    await as(ADMIN, `select public.admin_review_product('${PA1}', true)`);
  });
  it("deactivate: seller can switch their product off, but can not switch an inactive product back on", async () => {
    await as(SA, `select public.seller_set_product_inactive('${PA1}')`);
    expect(await statusOf(PA1)).toBe("inactive");
    await expect(as(SA, `update public.products set status = 'active' where id = '${PA1}'`)).rejects.toThrow();
    expect((await save(SA, { ...prod(SHOP_A, { title_fa: "نام جدید", images: [img(SHOP_A, 3)], variants: [v("M", "Black", 100, 9)] }), id: PA1 })).status).toBe("inactive");
    expect((await save(SA, { ...prod(SHOP_A, { title_fa: "نام جدید", images: [img(SHOP_A, 3)], variants: [v("M", "Black", 100, 9)] }), id: PA1, submit: true })).status).toBe("pending_review");
    await as(ADMIN, `select public.admin_review_product('${PA1}', true)`);
  });
});

describe("seller isolation (Seller A vs Seller B)", () => {
  it("setup: B has an active and a draft product", async () => {
    PB1 = (await save(SB, prod(SHOP_B, { title_fa: "محصول B" }) as never)).product_id;
    await as(SB, `select 1`);
    await save(SB, { ...prod(SHOP_B, { title_fa: "محصول B" }), id: PB1, submit: true });
    await as(ADMIN, `select public.admin_review_product('${PB1}', true)`);
    await save(SB, prod(SHOP_B, { title_fa: "پیش‌نویس B" }));
  });
  it("A sees only their own products in lists; B's private draft is invisible through the API", async () => {
    const rowsA = (await as<{ r: { total: number; rows: { id: string }[] } }>(SA, `select public.seller_list_products() as r`))[0].r;
    expect(rowsA.rows.map((x) => x.id)).toEqual([PA1]);
    const direct = await as<{ title_fa: string }>(SA, `select title_fa from public.products`);
    expect(direct.some((x) => x.title_fa === "پیش‌نویس B")).toBe(false);
    expect(direct.some((x) => x.title_fa === "محصول B")).toBe(true); // B's ACTIVE product is public by design
  });
  it("A can not read, edit, delete, deactivate or reassign B's products", async () => {
    await expect(as(SA, `select public.seller_get_product('${PB1}')`)).rejects.toThrow(/پیدا نشد/);
    await expect(save(SA, { ...prod(SHOP_A), id: PB1 })).rejects.toThrow(/پیدا نشد/);
    await expect(as(SA, `select public.seller_set_product_inactive('${PB1}')`)).rejects.toThrow(/پیدا نشد/);
    expect(await as(SA, `update public.products set title_fa = 'x' where id = '${PB1}' returning id`)).toHaveLength(0);
    expect(await as(SA, `delete from public.products where id = '${PB1}' returning id`)).toHaveLength(0);
    expect(await as(SA, `update public.product_variants set price = 10 where product_id = '${PB1}' returning id`)).toHaveLength(0);
    expect(await as(SA, `update public.inventory set quantity = 0 where variant_id in (select id from public.product_variants where product_id = '${PB1}') returning variant_id`)).toHaveLength(0);
    await expect(as(SA, `update public.products set seller_id = '${SHOP_B}' where id = '${PA1}'`)).rejects.toThrow();
    expect(await statusOf(PB1)).toBe("active");
  });
  it("A can not read B's stock numbers", async () => {
    expect(await as(SA, `select * from public.inventory where variant_id in (select id from public.product_variants where product_id = '${PB1}')`)).toHaveLength(0);
  });
});

describe("orders and stats are seller-scoped and free of customer data", () => {
  const addr = `'{"full_name":"Secret Name","phone":"09123456780","city":"Tehran","address_line":"Secret street 1"}'::jsonb`;
  let VA = "", VB = "", ORDER_A = "";
  it("setup: a buyer orders from A alone, then from A and B together; both are paid", async () => {
    VA = (await service<{ id: string }>(`select id from public.product_variants where product_id = '${PA1}' and size = 'M'`))[0].id;
    VB = (await service<{ id: string }>(`select id from public.product_variants where product_id = '${PB1}' and size = 'M'`))[0].id;
    const items = (...l: [string, number][]) => `'${JSON.stringify(l.map(([variant_id, quantity]) => ({ variant_id, quantity })))}'::jsonb`;
    const o1 = (await as<{ order_id: string; grand_total: string }>(BUYER, `select * from public.create_order(${addr}, ${items([VA, 2])}, null, 'k1')`))[0];
    const o2 = (await as<{ order_id: string; grand_total: string }>(BUYER, `select * from public.create_order(${addr}, ${items([VA, 1], [VB, 1])}, null, 'k2')`))[0];
    ORDER_A = o1.order_id;
    for (const [o, k] of [[o1, "p1"], [o2, "p2"]] as const) await service(`select public.confirm_order_paid('${o.order_id}', 'testgw', '${k}', ${o.grand_total})`);
  });
  it("A sees their two seller orders with items; B sees only their part of the mixed order", async () => {
    const a = (await as<{ r: { total: number; rows: { items: unknown[]; order_code: string }[] } }>(SA, `select public.seller_list_orders() as r`))[0].r;
    expect(a.total).toBe(2);
    const b = (await as<{ r: { total: number; rows: { items: { title_fa: string }[] }[] } }>(SB, `select public.seller_list_orders() as r`))[0].r;
    expect(b.total).toBe(1);
    expect(b.rows[0].items).toHaveLength(1);
    expect(b.rows[0].items[0].title_fa).toBe("محصول B");
  });
  it("no customer personal data is exposed by the seller functions", async () => {
    const blob = JSON.stringify((await as(SA, `select public.seller_list_orders() as r`))[0]) + JSON.stringify((await as(SA, `select public.seller_dashboard_stats() as r`))[0]);
    expect(blob).not.toMatch(/Secret|09123456780|Tehran|address/);
  });
  it("direct reads: a seller can not read the parent orders table or other sellers' order rows", async () => {
    expect(await as(SA, `select id from public.orders`)).toHaveLength(0);
    expect(await as(SB, `select id from public.seller_orders where seller_id = '${SHOP_A}'`)).toHaveLength(0);
    expect(await as(SB, `select id from public.order_items where seller_order_id in (select id from public.seller_orders where seller_id = '${SHOP_A}')`)).toHaveLength(0);
    expect(await as(SB, `select id from public.payments`)).toHaveLength(0);
  });
  it("sellers can not change financial fields or fake an order status; only the allowed fulfilment moves work", async () => {
    const [so] = await service<{ id: string }>(`select id from public.seller_orders where order_id = '${ORDER_A}' and seller_id = '${SHOP_A}'`);
    const before = (await service<{ seller_net: string; status: string }>(`select seller_net, status from public.seller_orders where id = '${so.id}'`))[0];
    // no UPDATE policy exists on seller_orders: the statements either error or touch zero rows
    expect(await as(SA, `update public.seller_orders set seller_net = 999999999 where id = '${so.id}' returning id`).catch(() => [])).toHaveLength(0);
    expect(await as(SA, `update public.seller_orders set status = 'delivered' where id = '${so.id}' returning id`).catch(() => [])).toHaveLength(0);
    expect((await service(`select seller_net, status from public.seller_orders where id = '${so.id}'`))[0]).toEqual(before);
    expect(await as(SA, `update public.orders set status = 'refunded' where id = '${ORDER_A}' returning id`).catch(() => [])).toHaveLength(0);
    expect((await service<{ status: string }>(`select status from public.orders where id = '${ORDER_A}'`))[0].status).not.toBe("refunded");
    await expect(as(SB, `select public.seller_set_order_status('${so.id}', 'accepted')`)).rejects.toThrow(/not found/);
    await expect(as(SA, `select public.seller_set_order_status('${so.id}', 'shipped')`)).rejects.toThrow(/not allowed/);
    await as(SA, `select public.seller_set_order_status('${so.id}', 'accepted')`);
    const row = (await as<{ r: { rows: { id: string; status: string }[] } }>(SA, `select public.seller_list_orders('accepted') as r`))[0].r.rows;
    expect(row.map((x) => x.id)).toContain(so.id);
  });
  it("stats are the real stored numbers (gross / commission / net) and scoped to the caller", async () => {
    const s = (await as<{ r: any }>(SA, `select public.seller_dashboard_stats() as r`))[0].r; // eslint-disable-line @typescript-eslint/no-explicit-any
    const stored = (await service<{ g: string; c: string; n: string; k: string }>(`select sum(items_subtotal) g, sum(commission_amount) c, sum(seller_net) n, count(*) k from public.seller_orders where seller_id = '${SHOP_A}'`))[0];
    expect(s.sales).toMatchObject({ gross_irr: Number(stored.g), commission_irr: Number(stored.c), net_irr: Number(stored.n), orders_counted: Number(stored.k) });
    expect(Number(stored.g) - Number(stored.c)).toBe(Number(stored.n));
    expect(s.orders.total).toBe(2);
    expect(s.orders.action_required).toBe(2);
    expect(s.products.active).toBe(1);
    expect(s.best_sellers[0]).toMatchObject({ product_id: PA1, quantity: 3 });
    const sB = (await as<{ r: any }>(SB, `select public.seller_dashboard_stats() as r`))[0].r; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(sB.sales.orders_counted).toBe(1);
    expect(sB.products).toMatchObject({ active: 1, draft: 1, total: 2 });
  });
  it("low stock lists only the caller's variants", async () => {
    await service(`update public.inventory set quantity = 3 + reserved where variant_id = '${VB}'`);
    const sA = (await as<{ r: { low_stock: { product_id: string }[] } }>(SA, `select public.seller_dashboard_stats(3) as r`))[0].r;
    expect(sA.low_stock.every((x) => x.product_id === PA1)).toBe(true);
    const sB = (await as<{ r: { low_stock: { product_id: string }[] } }>(SB, `select public.seller_dashboard_stats(3) as r`))[0].r;
    expect(sB.low_stock.map((x) => x.product_id)).toContain(PB1);
  });
});

describe("product listing: filter, search, sort, pagination happen in the database", () => {
  it("filters by status, searches, sorts and pages", async () => {
    for (const t of ["الف", "ب", "پ"]) await save(SA, prod(SHOP_A, { title_fa: `دسته ${t}` }));
    const call = async (args: string) => (await as<{ r: { total: number; rows: { title_fa: string; status: string }[] } }>(SA, `select public.seller_list_products(${args}) as r`))[0].r;
    expect((await call(`null, 'draft'`)).total).toBe(3);
    expect((await call(`'پ', null`)).rows.map((x) => x.title_fa)).toEqual(["دسته پ"]);
    const page = await call(`null, null, 'title', 2, 1`);
    expect(page.total).toBe(4);
    expect(page.rows).toHaveLength(2);
    expect((await call(`'%', null`)).total).toBe(0); // wildcard characters are escaped, not interpreted
  });
});

describe("storage policies (FAKE storage schema)", () => {
  it("sellers can write only inside their own folder", async () => {
    await service(`insert into storage.buckets (id, name, public) values ('product-images', 'product-images', true) on conflict do nothing`);
    await as(SA, `insert into storage.objects (bucket_id, name) values ('product-images', 'sellers/${SHOP_A}/a.jpg')`);
    await expect(as(SA, `insert into storage.objects (bucket_id, name) values ('product-images', 'sellers/${SHOP_B}/a.jpg')`)).rejects.toThrow(/row-level security/);
    await expect(as(SA, `insert into storage.objects (bucket_id, name) values ('product-images', 'products/x.jpg')`)).rejects.toThrow(/row-level security/);
    await expect(as(CUSTOMER, `insert into storage.objects (bucket_id, name) values ('product-images', 'sellers/${SHOP_A}/b.jpg')`)).rejects.toThrow(/row-level security/);
    await expect(as(PENDING, `insert into storage.objects (bucket_id, name) values ('product-images', 'sellers/${SHOP_P}/b.jpg')`)).rejects.toThrow(/row-level security/);
    await service(`insert into storage.objects (bucket_id, name) values ('product-images', 'sellers/${SHOP_B}/b.jpg')`);
    expect(await as(SA, `update storage.objects set name = name where name = 'sellers/${SHOP_B}/b.jpg' returning 1`)).toHaveLength(0);
    expect(await as(SA, `delete from storage.objects where name = 'sellers/${SHOP_B}/b.jpg' returning 1`)).toHaveLength(0);
    expect(await as(SA, `delete from storage.objects where name = 'sellers/${SHOP_A}/a.jpg' returning 1`)).toHaveLength(1);
  });
});

describe("the migration is re-runnable", () => {
  it("applies twice without error", async () => {
    await db.exec("reset role;");
    await db.exec(sql("migrations/20261227_seller_system.sql"));
  });
});
