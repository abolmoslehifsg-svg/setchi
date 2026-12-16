/**
 * Phase 8 SQL contract tests (PGlite = Postgres in WASM, NOT a Supabase project; PostgREST/Auth are emulated minimally):
 *  - sample catalog import: real UUIDs, IRR prices, idempotent, never creates sellers, operator-only
 *  - storefront read policies: customers see only active products + active variants + their stock
 *  - the exact embedded catalog query shape the browser uses, expressed as SQL joins under role anon/authenticated
 *  - orders only through create_order with server pricing, on imported variants
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const sql = (f: string) => readFileSync(resolve(__dirname, "..", f), "utf8");
const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ADMIN = U(1), CUSTOMER = U(2), OWNER = U(4), PENDING_OWNER = U(5);
const SHOP = U(101), SHOP_PENDING = U(102);
const MISSING_SHOP = U(999);

let db: PGlite;
let payload: unknown;

async function as<T = Record<string, unknown>>(uid: string | null, query: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  await db.exec(`set role ${uid ? "authenticated" : "anon"};`);
  try {
    return (await db.query<T>(query)).rows;
  } finally {
    await db.exec("reset role;");
  }
}
async function service<T = Record<string, unknown>>(query: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(query)).rows;
}
const exec = async (q: string) => { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); await db.exec(q); };
const txt = (v: string) => `'${v.replace(/'/g, "''")}'`;
const lit = (o: unknown) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const importAs = (seller: string, status = "active", p: unknown = payload) =>
  service<{ r: { products: number; variants: number; inventory_created: number } }>(
    `select public.import_sample_catalog('${seller}', ${lit(p)}, '${status}') as r`);

beforeAll(async () => {
  payload = JSON.parse(readFileSync(resolve(__dirname, "../seed/sample_catalog.json"), "utf8"));
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;`);
  await db.exec(sql("schema.sql").replace(/create extension if not exists "pgcrypto";/, ""));
  await db.exec(sql("rls.sql"));
  await db.exec(sql("commerce.sql"));
  await db.exec(sql("migrations/20261217_catalog_import.sql"));
  await db.exec(sql("migrations/20261218_storefront_read_policies.sql"));
  await db.exec(sql("migrations/20261219_inventory_stock_view.sql"));
  await db.exec(sql("migrations/20261220_search_products.sql"));
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on all tables in schema public to anon, authenticated;
    grant execute on all functions in schema public to anon, authenticated;`);
  await db.exec(sql("rls.sql").slice(sql("rls.sql").indexOf("revoke select on public.sellers")));
  await db.exec(sql("commerce.sql").slice(sql("commerce.sql").indexOf("-- ---------- grants ----------")));
  await db.exec(`revoke all on function public._release_reservation(uuid), public._seller_order_for_caller(uuid), public.new_order_code() from anon, authenticated, public;`);
  // the migration's own revokes were overridden by the blanket grant above: re-apply (same order as a real setup)
  await db.exec(`revoke all on function public.import_sample_catalog(uuid, jsonb, public.product_status), public.set_sample_catalog_status(uuid, public.product_status) from public, anon, authenticated;`);

  for (const [id, role] of [[ADMIN, "admin"], [CUSTOMER, "customer"], [OWNER, "seller"], [PENDING_OWNER, "seller"]] as const) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev');
      insert into public.profiles (id, role) values ('${id}', '${role}') on conflict (id) do update set role = excluded.role;`);
  }
  await db.exec(`insert into public.sellers (id, owner_id, shop_name, slug, status, commission_pct, phone, payout_info) values
    ('${SHOP}', '${OWNER}', 'Real shop', 'real', 'approved', 12, '0912', '{"iban":"secret"}'),
    ('${SHOP_PENDING}', '${PENDING_OWNER}', 'Pending shop', 'pending', 'pending', 12, '0913', '{}');
    update public.platform_settings set value_bigint = 0 where key = 'shipping_fee_per_seller_irr';`);
});

describe("import_sample_catalog: prerequisites and separation", () => {
  it("refuses a seller that does not exist (and creates nothing)", async () => {
    await expect(importAs(MISSING_SHOP)).rejects.toThrow(/does not exist or is not approved/);
    expect(Number((await service<{ n: string }>(`select count(*) n from public.products`))[0].n)).toBe(0);
    expect(Number((await service<{ n: string }>(`select count(*) n from public.sellers`))[0].n)).toBe(2); // no seller was invented
  });
  it("refuses a seller that is not approved", async () => {
    await expect(importAs(SHOP_PENDING)).rejects.toThrow(/not approved/);
  });
  it("is not callable by API roles at all (customer, anon) — operators only", async () => {
    await expect(as(CUSTOMER, `select public.import_sample_catalog('${SHOP}', ${lit(payload)}, 'active')`)).rejects.toThrow(/permission denied/);
    await expect(as(null, `select public.import_sample_catalog('${SHOP}', ${lit(payload)}, 'active')`)).rejects.toThrow(/permission denied/);
    await expect(as(CUSTOMER, `select public.set_sample_catalog_status('${SHOP}', 'inactive')`)).rejects.toThrow(/permission denied/);
  });
  it("rejects rows that are not marked as sample data, bad prices and bad SKUs", async () => {
    const base = (payload as { products: { external_ref: string; variants: Record<string, unknown>[] }[] }).products[0];
    const mk = (over: Record<string, unknown>, vover: Record<string, unknown> = {}) => ({ categories: [], products: [{ ...base, ...over, variants: [{ ...base.variants[0], ...vover }] }] });
    await expect(importAs(SHOP, "draft", mk({ external_ref: "real:1" }))).rejects.toThrow(/sample:/);
    await expect(importAs(SHOP, "draft", mk({}, { price_irr: -1 }))).rejects.toThrow(/invalid price_irr/);
    await expect(importAs(SHOP, "draft", mk({}, { sku: "REAL-1" }))).rejects.toThrow(/SMP-/);
    await expect(importAs(SHOP, "draft", mk({}, { quantity: -3 }))).rejects.toThrow(/invalid quantity/);
    expect(Number((await service<{ n: string }>(`select count(*) n from public.products`))[0].n)).toBe(0); // each failure rolled back
  });
});

describe("import_sample_catalog: result", () => {
  let firstIds: string[];
  it("creates products, one variant per size/colour, inventory, with real UUIDs and IRR prices", async () => {
    const r = await importAs(SHOP);
    const p = payload as { products: { variants: unknown[] }[] };
    const expectedVariants = p.products.reduce((n, x) => n + x.variants.length, 0);
    expect(r[0].r).toMatchObject({ products: p.products.length, variants: expectedVariants, inventory_created: expectedVariants });
    const v = await service<{ id: string; price: string; sku: string }>(`select id, price::text, sku from public.product_variants order by sku`);
    expect(v).toHaveLength(expectedVariants);
    expect(v.every((x) => /^[0-9a-f-]{36}$/.test(x.id))).toBe(true);
    firstIds = v.map((x) => x.id);
    // p1 costs 890000 toman = 8_900_000 IRR in the database
    const p1 = await service<{ price: string }>(`select distinct price::text from public.product_variants where sku like 'SMP-P1-%'`);
    expect(p1).toEqual([{ price: "8900000" }]);
    const inv = await service<{ quantity: number; reserved: number }>(`select distinct quantity, reserved from public.inventory`);
    expect(inv).toEqual([{ quantity: 20, reserved: 0 }]);
    const meta = await service<{ n: string }>(`select count(*) n from public.products where external_ref like 'sample:%' and 'sample' = any(tags) and seller_id = '${SHOP}'`);
    expect(Number(meta[0].n)).toBe(p.products.length);
  });
  it("is idempotent: re-running creates no duplicates, keeps the same UUIDs and never resets stock", async () => {
    await service(`update public.inventory set quantity = 7, reserved = 2 where variant_id = '${firstIds[0]}'`);
    const r = await importAs(SHOP);
    expect(r[0].r.inventory_created).toBe(0);
    const after = await service<{ id: string }>(`select id from public.product_variants order by sku`);
    expect(after.map((x) => x.id)).toEqual(firstIds);
    expect(Number((await service<{ n: string }>(`select count(*) n from public.products`))[0].n)).toBe((payload as { products: unknown[] }).products.length);
    expect(await service(`select quantity, reserved from public.inventory where variant_id = '${firstIds[0]}'`)).toEqual([{ quantity: 7, reserved: 2 }]);
    await service(`update public.inventory set quantity = 20, reserved = 0 where variant_id = '${firstIds[0]}'`);
  });
  it("a re-import applies new prices to the same rows", async () => {
    const p = JSON.parse(JSON.stringify(payload));
    p.products[0].variants.forEach((v: { price_irr: number }) => { v.price_irr = 9_900_000; });
    await importAs(SHOP, "active", p);
    expect(await service(`select distinct price::text from public.product_variants where sku like 'SMP-P1-%'`)).toEqual([{ price: "9900000" }]);
    await importAs(SHOP); // back to the seed
  });
  it("set_sample_catalog_status hides/shows only sample products", async () => {
    await service(`insert into public.products (seller_id, title, title_fa, status) values ('${SHOP}', 'real', 'واقعی', 'active')`);
    const n = await service<{ n: number }>(`select public.set_sample_catalog_status('${SHOP}', 'inactive') as n`);
    expect(n[0].n).toBe((payload as { products: unknown[] }).products.length);
    expect(await as(null, `select title from public.products`)).toEqual([{ title: "real" }]);
    await service(`select public.set_sample_catalog_status('${SHOP}', 'active')`);
    await service(`delete from public.products where title = 'real'`);
  });
});

/** The browser query (catalog-client CATALOG_SELECT) as SQL: product + approved seller + variants + inventory. */
const catalogSql = `
  select p.id, p.title_fa, v.id as variant_id, v.is_active, st.available
  from public.products p
  join public.sellers s on s.id = p.seller_id and s.status = 'approved'
  join public.product_variants v on v.product_id = p.id
  left join public.storefront_stock st on st.variant_id = v.id
  where p.status = 'active'`;

describe("storefront read policies (customer / anonymous)", () => {
  it("anon and customers see active products with active variants and their sellable stock (from the view)", async () => {
    for (const who of [null, CUSTOMER]) {
      const rows = await as<{ variant_id: string; available: number }>(who, catalogSql);
      expect(rows.length).toBeGreaterThan(30);
      expect(rows.every((r) => r.available === 20)).toBe(true);
    }
  });
  it("draft products are invisible (products, variants, inventory, images)", async () => {
    await service(`select public.set_sample_catalog_status('${SHOP}', 'draft')`);
    try {
      for (const who of [null, CUSTOMER]) {
        expect(await as(who, `select id from public.products`)).toEqual([]);
        expect(await as(who, `select id from public.product_variants`)).toEqual([]);
        expect(await as(who, `select variant_id from public.storefront_stock`)).toEqual([]);
        expect(await as(who, `select id from public.product_images`)).toEqual([]);
        expect(await as(who, catalogSql)).toEqual([]);
      }
      // the owner still sees their own drafts
      expect((await as(OWNER, `select id from public.products`)).length).toBeGreaterThan(0);
    } finally {
      await service(`select public.set_sample_catalog_status('${SHOP}', 'active')`);
    }
  });
  it("a deactivated variant of an ACTIVE product disappears for customers (corrective migration 20261218) but not for the owner", async () => {
    const [v] = await service<{ id: string }>(`select id from public.product_variants where sku = 'SMP-P1-S-BLACK'`);
    await service(`update public.product_variants set is_active = false where id = '${v.id}'`);
    try {
      for (const who of [null, CUSTOMER]) {
        expect(await as(who, `select id from public.product_variants where id = '${v.id}'`)).toEqual([]);
        expect(await as(who, `select variant_id from public.storefront_stock where variant_id = '${v.id}'`)).toEqual([]);
      }
      expect(await as(OWNER, `select id from public.product_variants where id = '${v.id}'`)).toHaveLength(1);
      expect(await as(OWNER, `select variant_id from public.inventory where variant_id = '${v.id}'`)).toHaveLength(1); // the owner still sees own stock rows
    } finally {
      await service(`update public.product_variants set is_active = true where id = '${v.id}'`);
    }
  });
  it("an unapproved seller's active product is not in the storefront query", async () => {
    await exec(`insert into public.products (id, seller_id, title, title_fa, status) values ('${U(900)}', '${SHOP_PENDING}', 't', 'ناتأیید', 'active');
                insert into public.product_variants (product_id, sku, size, color, price) values ('${U(900)}', 'PEND-1', 'M', '-', 1000);`);
    const rows = await as<{ title_fa: string }>(CUSTOMER, catalogSql);
    expect(rows.some((r) => r.title_fa === "ناتأیید")).toBe(false);
    await service(`delete from public.products where id = '${U(900)}'`);
  });
  it("private seller columns stay unreadable to customers (the embed only asks for public columns)", async () => {
    expect((await as(CUSTOMER, `select id, shop_name, slug, status from public.sellers`)).length).toBe(1); // approved shop only
    await expect(as(CUSTOMER, `select phone from public.sellers`)).rejects.toThrow(/permission denied/);
    await expect(as(CUSTOMER, `select payout_info from public.sellers`)).rejects.toThrow(/permission denied/);
  });
});

describe("customers cannot change prices, stock or order state directly; orders only via create_order", () => {
  it("cannot write variants, inventory or products", async () => {
    expect(await as(CUSTOMER, `update public.product_variants set price = 1 returning id`)).toEqual([]); // RLS hides every row from the write policy
    expect(await as(CUSTOMER, `update public.inventory set quantity = 999 returning variant_id`)).toEqual([]);
    expect(await as(CUSTOMER, `update public.products set status = 'draft' returning id`)).toEqual([]);
    await expect(as(CUSTOMER, `insert into public.product_variants (product_id, sku, size, color, price) select id, 'HACK', 'M', '-', 1 from public.products limit 1`)).rejects.toThrow(/row-level security/);
  });
  it("cannot insert orders or flip their status", async () => {
    await expect(as(CUSTOMER, `insert into public.orders (user_id, address_snapshot) values ('${CUSTOMER}', '{}'::jsonb)`)).rejects.toThrow();
  });
  it("create_order on an IMPORTED variant: server price (not any client value), pending_payment, reservation held", async () => {
    const [v] = await service<{ id: string }>(`select id from public.product_variants where sku = 'SMP-P3-L-BLACK'`);
    const addr = `'{"full_name":"A","phone":"09123456780","city":"Tehran","address_line":"Azadi st 1"}'::jsonb`;
    const its = `'${JSON.stringify([{ variant_id: v.id, quantity: 2, price: 1, unit_price: 1 }])}'::jsonb`; // forged prices are ignored
    const [o] = await as<{ order_id: string; subtotal: string; grand_total: string }>(CUSTOMER, `select * from public.create_order(${addr}, ${its}, null, 'phase8-key-1')`);
    expect(Number(o.subtotal)).toBe(37800000); // 2 x 1_890_000 toman x 10
    const ord = await as<{ status: string; stock_state: string }>(CUSTOMER, `select status, stock_state from public.orders where id = '${o.order_id}'`);
    expect(ord).toEqual([{ status: "pending_payment", stock_state: "reserved" }]);
    expect(await service(`select quantity, reserved from public.inventory where variant_id = '${v.id}'`)).toEqual([{ quantity: 20, reserved: 2 }]);
    // same key again: same order, no second reservation
    const [o2] = await as<{ order_id: string }>(CUSTOMER, `select * from public.create_order(${addr}, ${its}, null, 'phase8-key-1')`);
    expect(o2.order_id).toBe(o.order_id);
    expect(await service(`select reserved from public.inventory where variant_id = '${v.id}'`)).toEqual([{ reserved: 2 }]);
  });
  it("create_order refuses a deactivated imported variant and an unknown uuid", async () => {
    const [v] = await service<{ id: string }>(`select id from public.product_variants where sku = 'SMP-P2-M-GRAY'`);
    await service(`update public.product_variants set is_active = false where id = '${v.id}'`);
    const addr = `'{"full_name":"A","phone":"09123456780","city":"Tehran","address_line":"Azadi st 1"}'::jsonb`;
    const call = (id: string, key: string) => as(CUSTOMER, `select * from public.create_order(${addr}, '${JSON.stringify([{ variant_id: id, quantity: 1 }])}'::jsonb, null, '${key}')`);
    await expect(call(v.id, "phase8-off")).rejects.toThrow(/unavailable/);
    await expect(call(U(777), "phase8-unknown")).rejects.toThrow(/unavailable/);
    await service(`update public.product_variants set is_active = true where id = '${v.id}'`);
  });
  it("create_order refuses more than the sellable stock of the imported variant", async () => {
    const [v] = await service<{ id: string }>(`select id from public.product_variants where sku = 'SMP-P11-M-BLACK'`);
    await service(`update public.inventory set quantity = 1 where variant_id = '${v.id}'`);
    const addr = `'{"full_name":"A","phone":"09123456780","city":"Tehran","address_line":"Azadi st 1"}'::jsonb`;
    await expect(as(CUSTOMER, `select * from public.create_order(${addr}, '${JSON.stringify([{ variant_id: v.id, quantity: 2 }])}'::jsonb, null, 'phase8-stock')`)).rejects.toThrow(/insufficient stock/);
  });
});

describe("inventory counters are not exposed (migration 20261219)", () => {
  const OTHER_OWNER = U(7);
  let variantId: string;
  beforeAll(async () => {
    await exec(`insert into auth.users (id, email) values ('${OTHER_OWNER}', 'o2@t.dev');
      insert into public.profiles (id, role) values ('${OTHER_OWNER}', 'seller') on conflict (id) do update set role = excluded.role;
      insert into public.sellers (id, owner_id, shop_name, slug, status) values ('${U(103)}', '${OTHER_OWNER}', 'Other', 'other', 'approved');`);
    variantId = (await service<{ id: string }>(`select id from public.product_variants where sku = 'SMP-P5-30-BLACK'`))[0].id;
    await service(`update public.inventory set quantity = 12, reserved = 5 where variant_id = '${variantId}'`);
  });
  it("customer / anon: the view gives ONLY available = quantity - reserved", async () => {
    for (const who of [null, CUSTOMER]) {
      const r = await as<Record<string, unknown>>(who, `select * from public.storefront_stock where variant_id = '${variantId}'`);
      expect(r).toHaveLength(1);
      expect(Object.keys(r[0]).sort()).toEqual(["available", "product_id", "variant_id"]);
      expect(Number(r[0].available)).toBe(7);
    }
  });
  it("customer / anon can NOT read quantity or reserved from the table (no rows; anon: no privilege at all)", async () => {
    expect(await as(CUSTOMER, `select quantity, reserved from public.inventory`)).toEqual([]);
    expect(await as(CUSTOMER, `select quantity from public.inventory where variant_id = '${variantId}'`)).toEqual([]);
    await expect(as(null, `select quantity from public.inventory`)).rejects.toThrow(/permission denied/);
    await expect(as(null, `select reserved from public.inventory`)).rejects.toThrow(/permission denied/);
  });
  it("the view can not be used to read the counters or to widen access", async () => {
    await expect(as(CUSTOMER, `select quantity from public.storefront_stock`)).rejects.toThrow(/column .* does not exist/);
    await expect(as(CUSTOMER, `select reserved from public.storefront_stock`)).rejects.toThrow(/column .* does not exist/);
    await expect(as(CUSTOMER, `update public.storefront_stock set available = 999`)).rejects.toThrow(/permission denied|cannot update view/);
    await expect(as(CUSTOMER, `insert into public.storefront_stock (variant_id, available) values ('${variantId}', 1)`)).rejects.toThrow(/permission denied|cannot insert into view/);
  });
  it("customer can not change inventory at all", async () => {
    expect(await as(CUSTOMER, `update public.inventory set quantity = 999 returning variant_id`)).toEqual([]);
    await expect(as(CUSTOMER, `insert into public.inventory (variant_id, quantity) values ('${U(888)}', 5)`)).rejects.toThrow();
    await expect(as(CUSTOMER, `delete from public.inventory`)).resolves.toEqual([]);
    expect(await service(`select quantity, reserved from public.inventory where variant_id = '${variantId}'`)).toEqual([{ quantity: 12, reserved: 5 }]);
  });
  it("seller: sees only the inventory rows of their OWN shop; another seller sees none of them", async () => {
    const own = await as<{ variant_id: string; quantity: number; reserved: number }>(OWNER, `select variant_id, quantity, reserved from public.inventory where variant_id = '${variantId}'`);
    expect(own).toEqual([{ variant_id: variantId, quantity: 12, reserved: 5 }]);
    expect(await as(OTHER_OWNER, `select variant_id from public.inventory`)).toEqual([]);
    expect(await as(OTHER_OWNER, `update public.inventory set quantity = 1 returning variant_id`)).toEqual([]);
  });
  it("seller may edit quantity of own stock but still not the reservation counter", async () => {
    await as(OWNER, `update public.inventory set quantity = 13 where variant_id = '${variantId}'`);
    await expect(as(OWNER, `update public.inventory set reserved = 0 where variant_id = '${variantId}'`)).rejects.toThrow(/managed by the order functions/);
    expect(await service(`select quantity, reserved from public.inventory where variant_id = '${variantId}'`)).toEqual([{ quantity: 13, reserved: 5 }]);
  });
  it("admin reads all inventory rows with the counters", async () => {
    const r = await as<{ n: number }>(ADMIN, `select count(*)::int n from public.inventory`);
    expect(r[0].n).toBeGreaterThan(30);
    expect((await as<{ quantity: number; reserved: number }>(ADMIN, `select quantity, reserved from public.inventory where variant_id = '${variantId}'`))).toEqual([{ quantity: 13, reserved: 5 }]);
  });
  it("the view hides non-purchasable variants: inactive variant, draft product, unapproved seller", async () => {
    await service(`update public.product_variants set is_active = false where id = '${variantId}'`);
    expect(await as(CUSTOMER, `select 1 from public.storefront_stock where variant_id = '${variantId}'`)).toEqual([]);
    await service(`update public.product_variants set is_active = true where id = '${variantId}'`);
    await service(`select public.set_sample_catalog_status('${SHOP}', 'draft')`);
    expect(await as(CUSTOMER, `select 1 from public.storefront_stock`)).toEqual([]);
    await service(`select public.set_sample_catalog_status('${SHOP}', 'active')`);
    await service(`update public.sellers set status = 'suspended' where id = '${SHOP}'`);
    expect(await as(CUSTOMER, `select 1 from public.storefront_stock`)).toEqual([]);
    await service(`update public.sellers set status = 'approved' where id = '${SHOP}'`);
  });
  it("create_order still works for a customer who can not read inventory: the database decides price and stock, not the client", async () => {
    const addr = `'{"full_name":"A","phone":"09123456780","city":"Tehran","address_line":"Azadi st 1"}'::jsonb`;
    const call = (qty: number, key: string, forged: Record<string, unknown> = {}) =>
      as<{ subtotal: string }>(CUSTOMER, `select * from public.create_order(${addr}, '${JSON.stringify([{ variant_id: variantId, quantity: qty, ...forged }])}'::jsonb, null, '${key}')`);
    // available is 13 - 5 = 8; asking for 9 must fail even if the client claims plenty of stock
    await expect(call(9, "p9-over", { available: 1000, stock: 1000, quantity_available: 1000 })).rejects.toThrow(/insufficient stock/);
    const ok = await call(8, "p9-exact", { price: 1, unit_price: 1, available: 0 });
    expect(Number(ok[0].subtotal)).toBe(8 * 1_590_000 * 10);
    expect(await service(`select quantity, reserved from public.inventory where variant_id = '${variantId}'`)).toEqual([{ quantity: 13, reserved: 13 }]);
    expect(await as(CUSTOMER, `select available from public.storefront_stock where variant_id = '${variantId}'`)).toEqual([{ available: 0 }]);
    await expect(call(1, "p9-zero")).rejects.toThrow(/insufficient stock/);
  });
});

describe("storefront search (migration 20261220)", () => {
  type Hit = { product_id: string; total_count: string | number };
  const search = (who: string | null, args: string) => as<Hit>(who, `select * from public.search_storefront_products(${args})`);
  const titleOf = async (ids: string[]) =>
    ids.length ? (await service<{ title_fa: string }>(`select title_fa from public.products where id in (${ids.map((i) => `'${i}'`).join(",")}) order by title_fa`)).map((r) => r.title_fa) : [];
  let pendingProductId: string;
  beforeAll(async () => {
    await service(`select public.set_sample_catalog_status('${SHOP}', 'active')`);
    await service(`insert into public.brands (slug, name, name_fa) values ('acme', 'Acme', 'آکمه') on conflict do nothing`);
    await service(`update public.products set brand_id = (select id from public.brands where slug = 'acme') where external_ref = 'sample:p3'`);
    // a product of a NOT approved seller that matches the same words
    const cat = (await service<{ id: string }>(`select id from public.categories limit 1`))[0].id;
    pendingProductId = (await service<{ id: string }>(`insert into public.products (seller_id, category_id, title, title_fa, status)
      values ('${SHOP_PENDING}', '${cat}', 'Hoodie hidden', 'هودی پنهان', 'active') returning id`))[0].id;
    await service(`insert into public.product_variants (product_id, sku, size, color, price) values ('${pendingProductId}', 'PEND-1', 'M', 'Black', 1000)`);
  });

  it("anon and customers can call it; the result exposes only product_id and total_count", async () => {
    for (const who of [null, CUSTOMER]) {
      const r = await search(who, `'هودی'`);
      expect(r.length).toBeGreaterThan(0);
      expect(Object.keys(r[0]).sort()).toEqual(["product_id", "total_count"]);
    }
  });
  it("finds by product name, brand, description and category (Persian and Latin)", async () => {
    expect(await titleOf((await search(null, `'هودی سنگین'`)).map((h) => h.product_id))).toContain("هودی سنگین ضروری");
    expect(await titleOf((await search(null, `'Heavyweight Hoodie'`)).map((h) => h.product_id))).toContain("هودی سنگین ضروری");
    expect(await titleOf((await search(null, `'آکمه'`)).map((h) => h.product_id))).toEqual(["هودی سنگین ضروری"]); // brand
    expect((await search(null, `'فلیس'`)).length).toBeGreaterThan(0); // description_fa only
    expect((await search(null, `'cotton'`)).length).toBeGreaterThan(0); // description / tag
    const cat = (await service<{ slug: string; name_fa: string }>(`select slug, name_fa from public.categories where slug = 'hoodie'`))[0];
    expect((await search(null, `'${cat.name_fa}'`)).length).toBeGreaterThan(0); // category name
  });
  it("ranks a title match before a description-only match", async () => {
    const hits = await search(null, `'هودی'`);
    const first = await titleOf([hits[0].product_id]);
    expect(first[0]).toMatch(/هودی/);
  });
  it("normalises Arabic ي/ك, ZWNJ and Persian digits so both keyboards find the same product", async () => {
    const a = await search(null, `'تي‌شرت'`);
    const b = await search(null, `'تی شرت'`.replace(" ", "‌"));
    expect(a.length).toBeGreaterThan(0);
    expect(a.map((h) => h.product_id).sort()).toEqual(b.map((h) => h.product_id).sort());
  });
  it("matches exactly what the TypeScript normaliser produces (fa_norm parity)", async () => {
    const { normalizeFa } = await import("../../src/lib/search");
    for (const sample of ["تي‌شرت كتان", "شلوار ۱۲۳ ٤٥٦", "Hoodie ÀB", "کشیده"]) {
      expect((await service<{ n: string }>(`select public.fa_norm(${txt(sample)}) n`))[0].n).toBe(normalizeFa(sample));
    }
  });
  it("LIKE wildcards and backslashes in the query are literal text, not patterns", async () => {
    for (const q of ["%", "_", "\\", "%%%", "ه_د", "هو%"]) {
      expect(await search(null, txt(q))).toEqual([]);
    }
  });
  it("a hostile query string is just text (no SQL injection, no error)", async () => {
    for (const q of ["'; drop table public.products; --", "\" or 1=1 --", "a".repeat(5000)]) {
      expect(await search(null, txt(q))).toEqual([]);
    }
    expect(Number((await service<{ n: string }>(`select count(*) n from public.products`))[0].n)).toBeGreaterThan(10);
  });
  it("never returns draft/inactive products, deactivated variants, or products of unapproved sellers", async () => {
    const all = (await search(null, `null, null, null, null, null, null, 48, 0`)).map((h) => h.product_id);
    expect(all).not.toContain(pendingProductId);
    expect(await search(null, `'هودی پنهان'`)).toEqual([]);
    await service(`select public.set_sample_catalog_status('${SHOP}', 'draft')`);
    expect(await search(null, `null, null, null, null, null, null, 48, 0`)).toEqual([]);
    await service(`select public.set_sample_catalog_status('${SHOP}', 'active')`);
    await service(`update public.product_variants set is_active = false where sku like 'SMP-P3-%'`);
    expect(await titleOf((await search(null, `'هودی سنگین'`)).map((h) => h.product_id))).not.toContain("هودی سنگین ضروری");
    await service(`update public.product_variants set is_active = true where sku like 'SMP-P3-%'`);
    await service(`update public.sellers set status = 'suspended' where id = '${SHOP}'`);
    expect(await search(null, `'هودی'`)).toEqual([]);
    await service(`update public.sellers set status = 'approved' where id = '${SHOP}'`);
  });
  it("filters: category, colour, size and IRR price range (variant-level)", async () => {
    expect((await search(null, `null, 'hoodie'`)).length).toBeGreaterThan(0);
    for (const h of await search(null, `null, 'hoodie'`)) {
      expect((await service<{ slug: string }>(`select c.slug from public.products p join public.categories c on c.id = p.category_id where p.id = '${h.product_id}'`))[0].slug).toBe("hoodie");
    }
    expect(await search(null, `null, 'no-such-category'`)).toEqual([]);
    expect((await search(null, `null, null, 'olive'`)).length).toBeGreaterThan(0);
    expect(await search(null, `null, null, 'Magenta'`)).toEqual([]);
    expect((await search(null, `null, null, null, 'xxl'`)).length).toBeGreaterThan(0);
    expect(await search(null, `null, null, null, 'XXXXL'`)).toEqual([]);
    // p1 costs 8 900 000 IRR (890 000 toman)
    expect(await titleOf((await search(null, `'باکسی', null, null, null, 8000000, 9000000`)).map((h) => h.product_id))).toContain("تی‌شرت باکسی اورسایز");
    expect(await search(null, `'باکسی', null, null, null, 9000001, null`)).toEqual([]);
    expect(await search(null, `'باکسی', null, null, null, null, 8899999`)).toEqual([]);
  });
  it("paginates, reports the total on every row, clamps the limit and ignores negative offsets", async () => {
    const page1 = await search(null, `null, null, null, null, null, null, 5, 0`);
    const page2 = await search(null, `null, null, null, null, null, null, 5, 5`);
    expect(page1).toHaveLength(5);
    expect(Number(page1[0].total_count)).toBe(Number(page2[0].total_count));
    expect(Number(page1[0].total_count)).toBeGreaterThan(5);
    expect(page1.map((h) => h.product_id).filter((id) => page2.some((h) => h.product_id === id))).toEqual([]);
    expect((await search(null, `null, null, null, null, null, null, 100000, 0`)).length).toBeLessThanOrEqual(48);
    expect((await search(null, `null, null, null, null, null, null, 0, -5`)).length).toBe(1);
    expect(await search(null, `null, null, null, null, null, null, 5, 100000`)).toEqual([]);
  });
  it("the function does not widen table access: inventory counters stay unreadable", async () => {
    await expect(as(CUSTOMER, `select quantity from public.inventory`)).resolves.toEqual([]);
    await expect(as(null, `select quantity from public.inventory`)).rejects.toThrow(/permission denied/);
  });
});

describe("role matrix (local PGlite roles, NOT real JWTs)", () => {
  const roleOf = async (id: string) => (await service<{ role: string }>(`select role from public.profiles where id = '${id}'`))[0].role;
  it("a customer can not promote themselves or others (profiles.role / is_banned)", async () => {
    await expect(as(CUSTOMER, `update public.profiles set role = 'admin' where id = '${CUSTOMER}'`)).rejects.toThrow(/row-level security/);
    await expect(as(CUSTOMER, `update public.profiles set role = 'seller' where id = '${CUSTOMER}'`)).rejects.toThrow(/row-level security/);
    expect(await as(CUSTOMER, `update public.profiles set role = 'admin' where id = '${OWNER}' returning id`)).toEqual([]);
    expect(await roleOf(CUSTOMER)).toBe("customer");
    expect(await roleOf(OWNER)).toBe("seller");
  });
  it("a customer sees only their own profile; admin sees all; anon none", async () => {
    expect(await as(CUSTOMER, `select id from public.profiles`)).toEqual([{ id: CUSTOMER }]);
    expect((await as(ADMIN, `select id from public.profiles`)).length).toBeGreaterThan(2);
    expect(await as(null, `select id from public.profiles`)).toEqual([]);
  });
  it("a customer can not grant themselves a shop/seller row or approve a seller", async () => {
    await expect(as(CUSTOMER, `insert into public.sellers (owner_id, shop_name, slug, status) values ('${CUSTOMER}', 'X', 'x-shop', 'approved')`)).rejects.toThrow();
    expect(await as(OWNER, `update public.sellers set status = 'approved' where owner_id = '${PENDING_OWNER}' returning id`)).toEqual([]);
  });
  it("admin RPCs / privileged functions are not callable by anon", async () => {
    await expect(as(null, `select public.import_sample_catalog('${SHOP}', '[]'::jsonb, 'active')`)).rejects.toThrow(/permission denied/);
  });
});

describe("migrations 20261217 / 20261218 / 20261219", () => {
  it("are re-runnable and record themselves", async () => {
    await exec(sql("migrations/20261217_catalog_import.sql"));
    await exec(sql("migrations/20261218_storefront_read_policies.sql"));
    await exec(sql("migrations/20261219_inventory_stock_view.sql"));
    const names = (await service<{ name: string }>(`select name from public.app_migrations order by name`)).map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(["20261217_catalog_import", "20261218_storefront_read_policies", "20261219_inventory_stock_view"]));
  });
});
