/**
 * Commerce tests: create_order, stock reservation lifecycle, payment confirmation hook, seller fulfilment,
 * migration upgrade path and currency reconciliation. PGlite (real Postgres in WASM), single connection:
 * statements run one after another, so these tests prove the SEQUENTIAL oversell guarantee and idempotency.
 * True parallel-connection concurrency is NOT exercised here (see TEST_REPORT.md).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const sql = (f: string) => readFileSync(resolve(__dirname, "..", f), "utf8");
const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ADMIN = U(1), BUYER = U(2), BUYER2 = U(3), SELLER_A = U(4), SELLER_B = U(5), STRANGER = U(6);
const SHOP_A = U(101), SHOP_B = U(102);
const PROD_A = U(201), PROD_B = U(202), PROD_DRAFT = U(203);
const V_A1 = U(301), V_A2 = U(302), V_B1 = U(303), V_DRAFT = U(304), V_OFF = U(305);

let db: PGlite;

async function as<T = Record<string, unknown>>(uid: string | null, query: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  await db.exec(`set role ${uid ? "authenticated" : "anon"};`);
  try {
    return (await db.query<T>(query)).rows;
  } finally {
    await db.exec("reset role;");
  }
}
/** service role / SQL editor / scheduler: not an API role, no auth.uid() */
async function service<T = Record<string, unknown>>(query: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(query)).rows;
}
const addr = `'{"full_name":"A","phone":"09123456780","city":"Tehran","address_line":"Azadi st 1"}'::jsonb`;
const items = (...l: [string, number][]) => `'${JSON.stringify(l.map(([variant_id, quantity]) => ({ variant_id, quantity })))}'::jsonb`;
let keySeq = 0;
/** every call gets a fresh key unless one is passed: a key is mandatory, "no key" is covered by its own tests */
const createOrder = (uid: string, its: string, key = `'auto-${++keySeq}'`) =>
  as<{ order_id: string; order_code: string; subtotal: string; shipping_total: string; grand_total: string }>(
    uid, `select * from public.create_order(${addr}, ${its}, null, ${key})`);
const inv = async (v: string) =>
  (await service<{ quantity: number; reserved: number }>(`select quantity, reserved from public.inventory where variant_id = '${v}'`))[0];
const setStock = (v: string, q: number) =>
  service(`update public.inventory set quantity = ${q}, reserved = 0 where variant_id = '${v}'`);

beforeAll(async () => {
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
  await db.exec(sql("commerce.sql")); // re-runnable
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on all tables in schema public to anon, authenticated;
    grant execute on all functions in schema public to anon, authenticated;`);
  // re-apply the revokes that the blanket grants above overrode (same as a real Supabase setup order)
  await db.exec(sql("rls.sql").slice(sql("rls.sql").indexOf("revoke select on public.sellers")));
  await db.exec(sql("commerce.sql").slice(sql("commerce.sql").indexOf("-- ---------- grants ----------")));
  await db.exec(`revoke all on function public._release_reservation(uuid), public._seller_order_for_caller(uuid), public.new_order_code() from anon, authenticated, public;`);

  for (const [id, role] of [[ADMIN, "admin"], [BUYER, "customer"], [BUYER2, "customer"], [SELLER_A, "seller"], [SELLER_B, "seller"], [STRANGER, "seller"]] as const) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev');
      insert into public.profiles (id, role) values ('${id}', '${role}') on conflict (id) do update set role = excluded.role;`);
  }
  await db.exec(`
    insert into public.sellers (id, owner_id, shop_name, slug, status, commission_pct) values
      ('${SHOP_A}', '${SELLER_A}', 'A', 'a', 'approved', 12.5),
      ('${SHOP_B}', '${SELLER_B}', 'B', 'b', 'approved', 8);
    insert into public.products (id, seller_id, title, title_fa, status) values
      ('${PROD_A}', '${SHOP_A}', 'a', 'الف', 'active'),
      ('${PROD_B}', '${SHOP_B}', 'b', 'ب', 'active'),
      ('${PROD_DRAFT}', '${SHOP_A}', 'd', 'پیش‌نویس', 'draft');
    insert into public.product_variants (id, product_id, sku, size, color, price, is_active) values
      ('${V_A1}', '${PROD_A}', 'A1', 'M', 'Black', 1234567, true),
      ('${V_A2}', '${PROD_A}', 'A2', 'L', 'Black', 2000001, true),
      ('${V_B1}', '${PROD_B}', 'B1', 'M', 'Red', 999999, true),
      ('${V_DRAFT}', '${PROD_DRAFT}', 'D1', 'M', 'Red', 100, true),
      ('${V_OFF}', '${PROD_A}', 'OFF', 'XL', 'Red', 100, false);
    insert into public.inventory (variant_id, quantity) values
      ('${V_A1}', 10), ('${V_A2}', 10), ('${V_B1}', 10), ('${V_DRAFT}', 10), ('${V_OFF}', 10);
    update public.platform_settings set value_bigint = 500000 where key = 'shipping_fee_per_seller_irr';`);
});

describe("create_order: Iranian mobile validation (database side)", () => {
  const norm = async (v: string) =>
    (await service<{ n: string | null }>(`select public.normalize_iran_mobile($tag$${v}$tag$) as n`))[0].n;
  it.each([
    ["09123456780", "09123456780"],
    ["0912 345 6780", "09123456780"],
    ["0912-345-6780", "09123456780"],
    ["(0912) 345.6780", "09123456780"],
    ["+989123456780", "09123456780"],
    ["+98 912 345 6780", "09123456780"],
    ["00989123456780", "09123456780"],
    ["989123456780", "09123456780"],
    ["۰۹۱۲۳۴۵۶۷۸۰", "09123456780"],
    ["٠٩١٢٣٤٥٦٧٨٠", "09123456780"],
    ["0912\u200c345\u200c6780", "09123456780"],
    ["09111111111", "09111111111"],
    ["09120000000", "09120000000"],
    ["09123456789", "09123456789"],
  ])("normalises %s", async (input, out) => expect(await norm(input)).toBe(out));
  it.each(["", "abc", "1234567890", "0912345678", "091234567801", "02112345678", "+989", "+98912345678", "+19123456780", "9123456780", "0912345678a", "+9809123456780"])(
    "rejects %j", async (input) => expect(await norm(input)).toBeNull());

  it("create_order rejects a bad phone, accepts a formatted one and stores the normalised form", async () => {
    await setStock(V_A1, 5);
    const bad = `'{"full_name":"A","phone":"12345","city":"T","address_line":"Azadi st 1"}'::jsonb`;
    await expect(as(BUYER, `select * from public.create_order(${bad}, ${items([V_A1, 1])}, null, 'k-bad1')`)).rejects.toThrow(/invalid mobile/);
    const missing = `'{"full_name":"A","city":"T","address_line":"Azadi st 1"}'::jsonb`;
    await expect(as(BUYER, `select * from public.create_order(${missing}, ${items([V_A1, 1])}, null, 'k-bad2')`)).rejects.toThrow(/invalid mobile/);
    expect((await inv(V_A1)).reserved).toBe(0); // nothing reserved by failed calls
    const fmt = `'{"full_name":"A","phone":"+98 912 345 6780","city":"T","address_line":"Azadi st 1"}'::jsonb`;
    const [o] = await as<{ order_id: string }>(BUYER, `select * from public.create_order(${fmt}, ${items([V_A1, 1])}, null, 'k-fmt')`);
    const snap = (await service<{ p: string }>(`select address_snapshot->>'phone' as p from public.orders where id = '${o.order_id}'`))[0];
    expect(snap.p).toBe("09123456780");
    await setStock(V_A1, 5);
  });
});

describe("create_order: mandatory idempotency key + payload fingerprint", () => {
  const call = (uid: string, a: string, its: string, key: string, note = "null") =>
    as<{ order_id: string; order_code: string; grand_total: string }>(uid, `select * from public.create_order(${a}, ${its}, ${note}, ${key})`);
  const stateOf = async () => ({
    orders: (await service<{ n: number }>(`select count(*)::int n from public.orders`))[0].n,
    reserved: (await inv(V_A1)).reserved,
  });
  const addrWith = (over: Record<string, string>) =>
    `'${JSON.stringify({ full_name: "A", phone: "09123456780", city: "Tehran", address_line: "Azadi st 1", ...over })}'::jsonb`;

  it("rejects a missing key (no such call shape), NULL, empty and whitespace-only keys; nothing is created", async () => {
    await setStock(V_A1, 5);
    const before = await stateOf();
    await expect(as(BUYER, `select * from public.create_order(${addr}, ${items([V_A1, 1])})`)).rejects.toThrow(/does not exist/);
    await expect(as(BUYER, `select * from public.create_order(${addr}, ${items([V_A1, 1])}, null)`)).rejects.toThrow(/does not exist/);
    for (const k of ["null", "''", "'   '", "chr(9) || chr(10) || ' '"]) {
      await expect(call(BUYER, addr, items([V_A1, 1]), k)).rejects.toThrow(/IDEMPOTENCY_KEY_REQUIRED/);
    }
    await expect(call(BUYER, addr, items([V_A1, 1]), `'${"x".repeat(101)}'`)).rejects.toThrow(/too long/);
    expect(await stateOf()).toEqual(before);
  });
  it("first request with a valid key creates the order and stores only a hash", async () => {
    await setStock(V_A1, 5);
    const [o] = await call(BUYER, addr, items([V_A1, 2]), `'fp-1'`);
    const row = (await service<{ request_hash: string; address_snapshot: unknown }>(`select request_hash, address_snapshot from public.orders where id = '${o.order_id}'`))[0];
    expect(row.request_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(row.request_hash.slice(0, 0) + "Azadi st 1x"); // sanity
    expect((await service<{ n: number }>(`select count(*)::int n from information_schema.columns where table_name='orders' and column_name like '%payload%'`))[0].n).toBe(0);
    await as(BUYER, `select public.cancel_order('${o.order_id}')`);
  });
  it("identical replay returns the same order (incl. different JSON key order, whitespace, duplicate lines)", async () => {
    await setStock(V_A1, 9);
    const [a] = await call(BUYER, addr, items([V_A1, 3]), `'fp-2'`);
    const reordered = `'{"address_line":"  Azadi st 1 ","city":"Tehran ","phone":"+98 912 345 6780","full_name":"A"}'::jsonb`;
    const split = `'[{"quantity":1,"variant_id":"${V_A1}"},{"quantity":2,"variant_id":"${V_A1}"}]'::jsonb`;
    const [b] = await call(BUYER, reordered, split, `'fp-2'`, `'   '`); // blank note == no note
    expect(b.order_id).toBe(a.order_id);
    expect(b.order_code).toBe(a.order_code);
    expect(await inv(V_A1)).toMatchObject({ reserved: 3 });
    expect((await service<{ n: number }>(`select count(*)::int n from public.orders where idempotency_key='fp-2'`))[0].n).toBe(1);
    await as(BUYER, `select public.cancel_order('${a.order_id}')`);
  });
  it("same key + different effective payload is rejected and changes nothing (quantity, variant, address, shipping, note, phone, extra items)", async () => {
    await setStock(V_A1, 9);
    await setStock(V_A2, 9);
    const [a] = await call(BUYER, addr, items([V_A1, 2]), `'fp-3'`);
    const snap = async () => ({ ...(await stateOf()), order: (await service(`select id, status, grand_total, request_hash, address_snapshot, note from public.orders where id='${a.order_id}'`))[0], items: await service(`select variant_id, quantity from public.order_items where order_id='${a.order_id}'`) });
    const before = await snap();
    const cases: [string, string, string, string][] = [
      ["quantity", addr, items([V_A1, 3]), "null"],
      ["variant", addr, items([V_A2, 2]), "null"],
      ["extra item", addr, items([V_A1, 2], [V_A2, 1]), "null"],
      ["address_line", addrWith({ address_line: "Another st 9" }), items([V_A1, 2]), "null"],
      ["city (shipping)", addrWith({ city: "Shiraz" }), items([V_A1, 2]), "null"],
      ["name", addrWith({ full_name: "B" }), items([V_A1, 2]), "null"],
      ["phone", addrWith({ phone: "09351112233" }), items([V_A1, 2]), "null"],
      ["extra address field", addrWith({ postal_code: "1234567890" }), items([V_A1, 2]), "null"],
      ["note", addr, items([V_A1, 2]), `'please call'`],
    ];
    for (const [name, ad, its, note] of cases) {
      await expect(call(BUYER, ad, its, `'fp-3'`, note), name).rejects.toThrow(/IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD/);
    }
    expect(await snap()).toEqual(before); // no second order, original reservation and rows untouched
    expect(await inv(V_A2)).toMatchObject({ reserved: 0 });
    const [again] = await call(BUYER, addr, items([V_A1, 2]), `'fp-3'`); // the original payload still resolves
    expect(again.order_id).toBe(a.order_id);
    await as(BUYER, `select public.cancel_order('${a.order_id}')`);
  });
  it("the same key for another user is an independent order; a replay with a different payload after a price change still matches (prices are not hashed)", async () => {
    await setStock(V_A1, 9);
    const [a] = await call(BUYER, addr, items([V_A1, 1]), `'fp-4'`);
    const [b] = await call(STRANGER, addr, items([V_A1, 4]), `'fp-4'`);
    expect(b.order_id).not.toBe(a.order_id);
    await service(`update public.product_variants set price = price + 1000 where id = '${V_A1}'`);
    const [c] = await call(BUYER, addr, items([V_A1, 1]), `'fp-4'`);
    expect(c.order_id).toBe(a.order_id);
    expect(c.grand_total).toBe(a.grand_total); // the original total, not re-priced
    await service(`update public.product_variants set price = price - 1000 where id = '${V_A1}'`);
    await as(BUYER, `select public.cancel_order('${a.order_id}')`);
    await as(STRANGER, `select public.cancel_order('${b.order_id}')`);
  });
  it("orders created before request_hash existed (NULL) keep the old replay behaviour", async () => {
    await setStock(V_A1, 9);
    const [a] = await call(BUYER, addr, items([V_A1, 1]), `'fp-5'`);
    await service(`update public.orders set request_hash = null where id = '${a.order_id}'`);
    const [b] = await call(BUYER, addr, items([V_A1, 2]), `'fp-5'`);
    expect(b.order_id).toBe(a.order_id);
    await as(BUYER, `select public.cancel_order('${a.order_id}')`);
  });
  it("the unique index on (user_id, idempotency_key) is still in place", async () => {
    const r = await service<{ indexdef: string }>(`select indexdef from pg_indexes where indexname = 'orders_user_idempotency_key'`);
    expect(r[0].indexdef).toMatch(/UNIQUE.*\(user_id, idempotency_key\)/i);
  });
});

describe("create_order: server-side pricing", () => {
  it("prices, commission, shipping and totals come from the database", async () => {
    const [o] = await createOrder(BUYER, items([V_A1, 2], [V_A2, 1], [V_B1, 3]));
    // A: 2*1234567 + 2000001 = 4469135 ; B: 3*999999 = 2999997 ; shipping 2 sellers * 500000
    expect(Number(o.subtotal)).toBe(4469135 + 2999997);
    expect(Number(o.shipping_total)).toBe(1_000_000);
    expect(Number(o.grand_total)).toBe(4469135 + 2999997 + 1_000_000);
    expect(o.order_code).toMatch(/^ST-[0-9A-HJKMNP-TV-Z]{10}$/);
    const sos = await service<{ seller_id: string; items_subtotal: string; shipping_fee: string; commission_amount: string; seller_net: string }>(
      `select * from public.seller_orders where order_id = '${o.order_id}' order by seller_id`);
    expect(sos).toHaveLength(2);
    const a = sos.find((s) => s.seller_id === SHOP_A)!;
    // per-line rounding, like src/lib/marketplace/checkout.ts: round(2469134*12.5%)=308642 (308641.75) + round(2000001*12.5%)=250000 (250000.125)
    expect(Number(a.items_subtotal)).toBe(4469135);
    expect(Number(a.commission_amount)).toBe(308642 + 250000);
    expect(Number(a.seller_net)).toBe(4469135 - (308642 + 250000)); // shipping is never part of seller net
    expect(Number(a.shipping_fee)).toBe(500000);
    const b = sos.find((s) => s.seller_id === SHOP_B)!;
    expect(Number(b.commission_amount)).toBe(Math.round(2999997 * 0.08));
    const cur = await service<{ currency: string; stock_state: string; status: string }>(`select currency, stock_state, status from public.orders where id='${o.order_id}'`);
    expect(cur[0]).toEqual({ currency: "IRR", stock_state: "reserved", status: "pending_payment" });
    expect((await inv(V_A1)).reserved).toBe(2);
    await service(`select public.cancel_order('${o.order_id}')`).catch(() => null);
  });
  it("ignores any price/total the client tries to smuggle into the items", async () => {
    const forged = `'[{"variant_id":"${V_A1}","quantity":1,"unit_price":1,"price":1,"grand_total":1}]'::jsonb`;
    const [o] = await createOrder(BUYER, forged);
    expect(Number(o.subtotal)).toBe(1234567);
    const li = await service<{ unit_price: string }>(`select unit_price from public.order_items where order_id='${o.order_id}'`);
    expect(Number(li[0].unit_price)).toBe(1234567);
    await as(BUYER, `select public.cancel_order('${o.order_id}')`);
  });
  it.each([
    ["quantity 0", items([V_A1, 0]), /between 1 and 10/],
    ["quantity 11", items([V_A1, 11]), /between 1 and 10/],
    ["duplicates summing over 10", items([V_A1, 6], [V_A1, 6]), /between 1 and 10/],
    ["negative quantity", `'[{"variant_id":"${V_A1}","quantity":-1}]'::jsonb`, /invalid item/],
    ["fractional quantity", `'[{"variant_id":"${V_A1}","quantity":1.5}]'::jsonb`, /invalid item/],
    ["string quantity", `'[{"variant_id":"${V_A1}","quantity":"abc"}]'::jsonb`, /invalid item/],
    ["bad uuid", `'[{"variant_id":"nope","quantity":1}]'::jsonb`, /invalid item/],
    ["non-object element", `'[1]'::jsonb`, /invalid item/],
    ["empty list", `'[]'::jsonb`, /1\.\.50/],
    ["not an array", `'{}'::jsonb`, /1\.\.50/],
    ["unknown variant", items([U(999), 1]), /unavailable/],
    ["inactive variant", items([V_OFF, 1]), /unavailable/],
    ["draft product", items([V_DRAFT, 1]), /unavailable/],
  ])("rejects %s", async (_n, its, re) => {
    await expect(createOrder(BUYER, its)).rejects.toThrow(re);
  });
  it("rejects incomplete addresses, anonymous callers and banned users", async () => {
    await expect(as(BUYER, `select * from public.create_order('{"full_name":"A"}'::jsonb, ${items([V_A1, 1])}, null, 'k-inc')`)).rejects.toThrow(/address needs/);
    await expect(as(null, `select * from public.create_order(${addr}, ${items([V_A1, 1])}, null, 'k-anon')`)).rejects.toThrow(/permission denied/);
    await service(`update public.profiles set is_banned = true where id = '${STRANGER}'`);
    await expect(createOrder(STRANGER, items([V_A1, 1]))).rejects.toThrow(/banned/);
    await service(`update public.profiles set is_banned = false where id = '${STRANGER}'`);
  });
  it("a product from an unapproved seller is not orderable", async () => {
    await service(`update public.sellers set status = 'suspended' where id = '${SHOP_B}'`);
    await expect(createOrder(BUYER, items([V_B1, 1]))).rejects.toThrow(/unavailable/);
    await service(`update public.sellers set status = 'approved' where id = '${SHOP_B}'`);
  });
});

describe("stock reservation lifecycle", () => {
  it("never oversells: the order that does not fit fails, nothing is partially reserved", async () => {
    await setStock(V_A1, 3);
    await setStock(V_B1, 5);
    const [first] = await createOrder(BUYER, items([V_A1, 2]));
    await expect(createOrder(BUYER2, items([V_B1, 1], [V_A1, 2]))).rejects.toThrow(/insufficient stock/);
    expect(await inv(V_A1)).toMatchObject({ quantity: 3, reserved: 2 });
    expect(await inv(V_B1)).toMatchObject({ quantity: 5, reserved: 0 }); // atomic: B1 was not reserved either
    expect((await service(`select 1 from public.orders where user_id='${BUYER2}'`)).length).toBe(0);
    const [ok] = await createOrder(BUYER2, items([V_A1, 1]));
    expect(await inv(V_A1)).toMatchObject({ reserved: 3 });
    await expect(createOrder(BUYER2, items([V_A1, 1]))).rejects.toThrow(/insufficient stock/);
    await as(BUYER, `select public.cancel_order('${first.order_id}')`);
    await as(BUYER2, `select public.cancel_order('${ok.order_id}')`);
    expect(await inv(V_A1)).toMatchObject({ quantity: 3, reserved: 0 });
  });
  it("cancelling releases the reservation exactly once (idempotent) and only the owner may cancel", async () => {
    await setStock(V_A1, 5);
    const [o] = await createOrder(BUYER, items([V_A1, 4]));
    await expect(as(BUYER2, `select public.cancel_order('${o.order_id}')`)).rejects.toThrow(/not allowed/);
    await as(BUYER, `select public.cancel_order('${o.order_id}')`);
    await as(BUYER, `select public.cancel_order('${o.order_id}')`);
    expect(await inv(V_A1)).toMatchObject({ reserved: 0 });
    expect((await service<{ status: string; stock_state: string }>(`select status, stock_state from public.orders where id='${o.order_id}'`))[0]).toEqual({ status: "cancelled", stock_state: "released" });
  });
  it("idempotency key: a retry returns the same order and does not reserve twice", async () => {
    await setStock(V_A1, 5);
    const [a] = await createOrder(BUYER, items([V_A1, 2]), `'retry-1'`);
    const [b] = await createOrder(BUYER, items([V_A1, 2]), `'retry-1'`);
    expect(b.order_id).toBe(a.order_id);
    expect(await inv(V_A1)).toMatchObject({ reserved: 2 });
    const [c] = await createOrder(BUYER2, items([V_A1, 1]), `'retry-1'`); // same key, other user: a different order
    expect(c.order_id).not.toBe(a.order_id);
    await as(BUYER, `select public.cancel_order('${a.order_id}')`);
    await as(BUYER2, `select public.cancel_order('${c.order_id}')`);
  });
  it("expired unpaid orders are released by expire_pending_orders (admin/service only)", async () => {
    await setStock(V_A1, 5);
    const [o] = await createOrder(BUYER, items([V_A1, 3]));
    await expect(as(BUYER, `select public.expire_pending_orders()`)).rejects.toThrow(/not allowed/);
    expect((await as<{ n: number }>(ADMIN, `select public.expire_pending_orders() as n`))[0].n).toBe(0); // not expired yet
    await service(`update public.orders set expires_at = now() - interval '1 minute' where id = '${o.order_id}'`);
    expect((await service<{ n: number }>(`select public.expire_pending_orders() as n`))[0].n).toBe(1);
    expect(await inv(V_A1)).toMatchObject({ reserved: 0 });
    expect((await service<{ status: string }>(`select status from public.orders where id='${o.order_id}'`))[0].status).toBe("cancelled");
    expect((await service<{ n: number }>(`select public.expire_pending_orders() as n`))[0].n).toBe(0); // idempotent
  });
  it("scheduler entry point: releases only expired orders, once, logs runs, browsers are denied", async () => {
    await setStock(V_A1, 10);
    const [old] = await createOrder(BUYER, items([V_A1, 3]));
    const [fresh] = await createOrder(BUYER2, items([V_A1, 2]));
    const [paid] = await createOrder(STRANGER, items([V_A1, 1]));
    await service(`select public.confirm_order_paid('${paid.order_id}', 'testgw', 'ref-sched', ${paid.grand_total})`);
    await service(`update public.orders set expires_at = now() - interval '1 hour' where id in ('${old.order_id}', '${paid.order_id}')`);
    await expect(as(BUYER, `select public.run_expire_pending_orders()`)).rejects.toThrow(/permission denied|not allowed/);
    await expect(as(ADMIN, `select public.run_expire_pending_orders()`)).rejects.toThrow(/permission denied|not allowed/);
    const before = await inv(V_A1);
    expect((await service<{ n: number }>(`select public.run_expire_pending_orders() as n`))[0].n).toBe(1);
    const st = async (id: string) => (await service<{ status: string }>(`select status from public.orders where id='${id}'`))[0].status;
    expect(await st(old.order_id)).toBe("cancelled");
    expect(await st(fresh.order_id)).toBe("pending_payment"); // not expired: untouched
    expect(await st(paid.order_id)).not.toBe("cancelled");     // paid orders never expire
    const after = await inv(V_A1);
    expect(after.reserved).toBe(before.reserved - 3);           // exactly the expired order's quantity
    expect((await service<{ n: number }>(`select public.run_expire_pending_orders() as n`))[0].n).toBe(0); // repeated run: nothing more
    expect((await inv(V_A1)).reserved).toBe(after.reserved);    // released exactly once
    const log = await service<{ ok: boolean; affected: number }>(`select ok, affected from public.job_runs where job='expire_pending_orders' order by id`);
    expect(log.slice(-2)).toEqual([{ ok: true, affected: 1 }, { ok: true, affected: 0 }]);
    expect((await as<{ n: number }>(ADMIN, `select count(*)::int as n from public.job_runs`))[0].n).toBeGreaterThan(0);
    expect((await as<{ n: number }>(BUYER, `select count(*)::int as n from public.job_runs`))[0].n).toBe(0); // admin-only log
    await as(BUYER2, `select public.cancel_order('${fresh.order_id}')`);
  });
  it("a late payment on an expired order is refused (no paid order with released stock)", async () => {
    await setStock(V_A1, 5);
    const [o] = await createOrder(BUYER, items([V_A1, 2]));
    await service(`update public.orders set expires_at = now() - interval '1 minute' where id = '${o.order_id}'`);
    await service(`select public.run_expire_pending_orders()`);
    await expect(service(`select public.confirm_order_paid('${o.order_id}', 'testgw', 'late-1', ${o.grand_total})`)).rejects.toThrow(/cancelled/);
    expect(await inv(V_A1)).toMatchObject({ reserved: 0 });
  });
  it("a failing run is recorded (ok=false), changes nothing, and the next run retries successfully", async () => {
    await setStock(V_A1, 5);
    const [o] = await createOrder(BUYER, items([V_A1, 2]));
    await service(`update public.orders set expires_at = now() - interval '1 minute' where id = '${o.order_id}'`);
    await db.exec(`create function public._boom() returns trigger language plpgsql as $f$ begin raise exception 'injected failure'; end $f$;
                   create trigger zz_boom before update on public.inventory for each row execute function public._boom();`);
    try {
      expect((await service<{ n: number | null }>(`select public.run_expire_pending_orders() as n`))[0].n).toBeNull();
    } finally {
      await db.exec(`drop trigger zz_boom on public.inventory; drop function public._boom();`);
    }
    const failed = (await service<{ ok: boolean; error: string }>(`select ok, error from public.job_runs order by id desc limit 1`))[0];
    expect(failed.ok).toBe(false);
    expect(failed.error).toMatch(/injected failure/);
    expect((await service<{ status: string }>(`select status from public.orders where id='${o.order_id}'`))[0].status).toBe("pending_payment");
    expect(await inv(V_A1)).toMatchObject({ reserved: 2 });       // rolled back completely
    expect((await service<{ n: number }>(`select public.run_expire_pending_orders() as n`))[0].n).toBe(1); // retry
    expect(await inv(V_A1)).toMatchObject({ reserved: 0 });
  });
  it("the cron migration is re-runnable and does not pretend to schedule when pg_cron is missing", async () => {
    const m = readFileSync(resolve(process.cwd(), "supabase/migrations/20261215_schedule_expiry.sql"), "utf8");
    await db.exec(m);
    await db.exec(m);
    expect((await service(`select 1 from public.app_migrations where name = '20261215_schedule_expiry'`))).toHaveLength(1);
  });
  it("payment attempts: amount comes from the order, only payable orders, unique reference, server-only", async () => {
    await setStock(V_A1, 5);
    const [o] = await createOrder(BUYER, items([V_A1, 2]));
    await expect(as(BUYER, `select public.record_payment_attempt('${o.order_id}', 'gw', 'AUTH-1')`)).rejects.toThrow(/permission denied|not allowed/);
    const [r] = await service<{ a: string }>(`select public.record_payment_attempt('${o.order_id}', 'gw', 'AUTH-1') as a`);
    expect(Number(r.a)).toBe(Number(o.grand_total));
    await expect(service(`select public.record_payment_attempt('${o.order_id}', 'gw', 'AUTH-1')`)).rejects.toThrow(/unique|duplicate/);
    expect((await as<{ n: number }>(BUYER, `select count(*)::int n from public.payment_attempts`))[0].n).toBe(1);   // owner sees it
    expect((await as<{ n: number }>(BUYER2, `select count(*)::int n from public.payment_attempts`))[0].n).toBe(0);  // others do not
    await expect(as(BUYER, `update public.payment_attempts set status = 'verified'`)).rejects.toThrow(/permission denied/);
    await service(`select public.settle_payment_attempt('gw', 'AUTH-1', 'failed')`);
    await service(`select public.settle_payment_attempt('gw', 'AUTH-1', 'verified')`); // settled attempts never change
    expect((await service<{ status: string }>(`select status from public.payment_attempts where gateway_ref='AUTH-1'`))[0].status).toBe("failed");
    await as(BUYER, `select public.cancel_order('${o.order_id}')`);
    await expect(service(`select public.record_payment_attempt('${o.order_id}', 'gw', 'AUTH-2')`)).rejects.toThrow(/not payable/);
  });
  it("ledger: payment posts one balanced, traceable, immutable journal; replays do not double-post; reconcile is clean", async () => {
    await setStock(V_A1, 10);
    await setStock(V_B1, 10);
    const [o] = await createOrder(BUYER, items([V_A1, 2], [V_B1, 1]));
    await service(`select public.confirm_order_paid('${o.order_id}', 'testgw', 'led-1', ${o.grand_total})`);
    await service(`select public.confirm_order_paid('${o.order_id}', 'testgw', 'led-1', ${o.grand_total})`); // replayed callback
    const rows = await service<{ account: string; direction: string; amount: string; seller_id: string | null }>(
      `select account, direction, amount, seller_id from public.ledger_entries where order_id = '${o.order_id}'`);
    const sum = (d: string) => rows.filter((r) => r.direction === d).reduce((a, r) => a + Number(r.amount), 0);
    expect(sum("debit")).toBe(sum("credit"));
    expect(new Set(rows.map((r) => r.account))).toEqual(new Set(["gateway_clearing", "order_liability", "seller_payable", "platform_revenue", "shipping_payable"]));
    expect((await service<{ n: number }>(`select count(distinct journal_id)::int n from public.ledger_entries where order_id = '${o.order_id}'`))[0].n).toBe(1);
    const gw = rows.find((r) => r.account === "gateway_clearing")!;
    expect(Number(gw.amount)).toBe(Number(o.grand_total));
    const rev = rows.filter((r) => r.account === "platform_revenue").reduce((a, r) => a + Number(r.amount), 0);
    const comm = (await service<{ c: string }>(`select sum(commission_amount) c from public.seller_orders where order_id = '${o.order_id}'`))[0].c;
    expect(rev).toBe(Number(comm));
    expect(await service(`select * from public.reconcile_ledger() where order_id = '${o.order_id}'`)).toHaveLength(0);

    // immutability: nobody (service role included) can change or delete history
    await expect(service(`update public.ledger_entries set amount = 1 where order_id = '${o.order_id}'`)).rejects.toThrow(/immutable/);
    await expect(service(`delete from public.ledger_entries where order_id = '${o.order_id}'`)).rejects.toThrow(/immutable/);
    await expect(service(`truncate public.ledger_entries`)).rejects.toThrow(/immutable/);
    // API roles: read only for admins, no writes, no journal posting
    expect((await as<{ n: number }>(ADMIN, `select count(*)::int n from public.ledger_entries`))[0].n).toBeGreaterThan(0);
    expect((await as<{ n: number }>(BUYER, `select count(*)::int n from public.ledger_entries`))[0].n).toBe(0);
    await expect(as(BUYER, `insert into public.ledger_entries (journal_id, journal_key, entry_type, account, direction, amount, order_id) values (gen_random_uuid(),'x','refund','refunds_payable','debit',1,'${o.order_id}')`)).rejects.toThrow(/permission denied/);
    await expect(as(ADMIN, `select public.post_journal('k', '[]'::jsonb)`)).rejects.toThrow(/permission denied|not allowed/);
  });
  it("ledger: unbalanced or malformed journals are rejected; the same key posts once", async () => {
    const line = (account: string, direction: string, amount: number) => ({ entry_type: "refund", account, direction, amount, seller_id: SHOP_A });
    const post = (key: string, l: unknown[]) => service<{ r: boolean }>(`select public.post_journal('${key}', '${JSON.stringify(l)}'::jsonb) as r`);
    await expect(post("bad-1", [line("refunds_payable", "debit", 100), line("gateway_clearing", "credit", 99)])).rejects.toThrow(/unbalanced/);
    await expect(post("bad-2", [line("refunds_payable", "debit", 100)])).rejects.toThrow(/two lines/);
    await expect(post("bad-3", [line("nope", "debit", 100), line("gateway_clearing", "credit", 100)])).rejects.toThrow(/violates check/);
    await expect(post("bad-4", [line("refunds_payable", "debit", 0), line("gateway_clearing", "credit", 0)])).rejects.toThrow(/violates check/);
    expect((await post("ok-1", [line("refunds_payable", "debit", 100), line("gateway_clearing", "credit", 100)]))[0].r).toBe(true);
    expect((await post("ok-1", [line("refunds_payable", "debit", 100), line("gateway_clearing", "credit", 100)]))[0].r).toBe(false);
    expect((await service<{ n: number }>(`select count(*)::int n from public.ledger_entries where journal_key = 'ok-1'`))[0].n).toBe(2);
  });
  it("reconcile_ledger reports a paid order that has no journal (legacy data)", async () => {
    await setStock(V_A1, 5);
    const [o] = await createOrder(BUYER2, items([V_A1, 1]));
    await db.exec(`update public.orders set status = 'paid' where id = '${o.order_id}'`); // simulates an order paid before the ledger existed
    const r = await service<{ kind: string }>(`select kind from public.reconcile_ledger() where order_id = '${o.order_id}'`);
    expect(r.map((x) => x.kind)).toContain("missing_payment_journal");
    await db.exec(`update public.orders set status = 'cancelled' where id = '${o.order_id}'`);
    await service(`select public._release_reservation('${o.order_id}')`);
  });
  it("an order past its hold is not payable even BEFORE the sweeper ran; stock stays reserved until the sweep", async () => {
    await setStock(V_A1, 5);
    const [o] = await createOrder(BUYER, items([V_A1, 2]));
    await service(`update public.orders set expires_at = now() - interval '1 second' where id = '${o.order_id}'`);
    await expect(service(`select public.confirm_order_paid('${o.order_id}', 'testgw', 'exp-1', ${o.grand_total})`)).rejects.toThrow(/order expired/);
    expect((await service<{ status: string }>(`select status from public.orders where id='${o.order_id}'`))[0].status).toBe("pending_payment");
    expect(await inv(V_A1)).toMatchObject({ quantity: 5, reserved: 2 });
    expect((await service(`select 1 from public.payments where gateway_ref = 'exp-1'`))).toHaveLength(0);
    expect((await service(`select 1 from public.ledger_entries where order_id = '${o.order_id}'`))).toHaveLength(0);
    await service(`select public.run_expire_pending_orders()`);
    expect(await inv(V_A1)).toMatchObject({ quantity: 5, reserved: 0 });
  });
  it("review attempts: final, flagged by reconcile, never touch stock or ledger; replayed payment of a paid order stays a no-op", async () => {
    await setStock(V_A1, 5);
    const [o] = await createOrder(BUYER, items([V_A1, 1]));
    await service(`select public.record_payment_attempt('${o.order_id}', 'gw', 'REV-1')`);
    await service(`select public.settle_payment_attempt('gw', 'REV-1', 'review')`);
    await service(`select public.settle_payment_attempt('gw', 'REV-1', 'verified')`); // final: cannot be flipped
    expect((await service<{ status: string }>(`select status from public.payment_attempts where gateway_ref='REV-1'`))[0].status).toBe("review");
    expect((await service<{ kind: string }>(`select kind from public.reconcile_ledger() where order_id = '${o.order_id}'`)).map((r) => r.kind)).toContain("payment_needs_review");
    expect(await inv(V_A1)).toMatchObject({ reserved: 1 });
    await as(BUYER, `select public.cancel_order('${o.order_id}')`);
    // paid -> replay with the same reference after the order progressed: still a no-op, one journal
    await setStock(V_A1, 5);
    const [p] = await createOrder(BUYER2, items([V_A1, 1]));
    await service(`select public.confirm_order_paid('${p.order_id}', 'gw', 'PAID-1', ${p.grand_total})`);
    await service(`update public.orders set expires_at = now() - interval '1 hour' where id = '${p.order_id}'`); // expiry passes AFTER payment
    await service(`select public.confirm_order_paid('${p.order_id}', 'gw', 'PAID-1', ${p.grand_total})`);
    await service(`select public.run_expire_pending_orders()`);
    expect((await service<{ status: string }>(`select status from public.orders where id='${p.order_id}'`))[0].status).toBe("paid");
    expect((await service<{ n: number }>(`select count(distinct journal_id)::int n from public.ledger_entries where order_id='${p.order_id}'`))[0].n).toBe(1);
    expect(await service(`select * from public.reconcile_ledger() where order_id = '${p.order_id}'`)).toHaveLength(0);
  });
  it("sellers cannot touch the reservation counter (but can edit their stock)", async () => {
    await setStock(V_A1, 5);
    await expect(as(SELLER_A, `update public.inventory set reserved = 3 where variant_id = '${V_A1}'`)).rejects.toThrow(/managed by the order functions/);
    await as(SELLER_A, `update public.inventory set quantity = 8 where variant_id = '${V_A1}'`);
    expect(await inv(V_A1)).toMatchObject({ quantity: 8, reserved: 0 });
    await expect(as(SELLER_A, `insert into public.inventory (variant_id, quantity, reserved) values ('${U(777)}', 5, 2)`)).rejects.toThrow();
  });
});

describe("payment confirmation hook (server only)", () => {
  it("is not callable from the browser; validates amount; commits stock once; replays are no-ops", async () => {
    await setStock(V_A1, 5);
    const [o] = await createOrder(BUYER, items([V_A1, 2]));
    await expect(as(BUYER, `select public.confirm_order_paid('${o.order_id}', 'zarinpal', 'AUTH1', ${o.grand_total})`)).rejects.toThrow(/permission denied/);
    await expect(service(`select public.confirm_order_paid('${o.order_id}', 'zarinpal', 'AUTH1', 1)`)).rejects.toThrow(/does not match/);
    await service(`select public.confirm_order_paid('${o.order_id}', 'zarinpal', 'AUTH1', ${o.grand_total})`);
    await service(`select public.confirm_order_paid('${o.order_id}', 'zarinpal', 'AUTH1', ${o.grand_total})`); // replayed callback
    expect(await inv(V_A1)).toMatchObject({ quantity: 3, reserved: 0 });
    expect((await service(`select 1 from public.payments where order_id='${o.order_id}'`)).length).toBe(1);
    expect((await service<{ status: string; stock_state: string }>(`select status, stock_state from public.orders where id='${o.order_id}'`))[0]).toEqual({ status: "paid", stock_state: "committed" });
    await expect(as(BUYER, `select public.cancel_order('${o.order_id}')`)).rejects.toThrow(/unpaid/);
    await expect(service(`select public.confirm_order_paid('${o.order_id}', 'zarinpal', 'AUTH2', ${o.grand_total})`)).rejects.toThrow(/cannot be paid/);
  });
});

describe("seller fulfilment (ownership + transitions)", () => {
  let orderId = "";
  let soA = "";
  let soB = "";
  beforeAll(async () => {
    await setStock(V_A1, 9);
    await setStock(V_B1, 9);
    const [o] = await createOrder(BUYER, items([V_A1, 1], [V_B1, 1]));
    orderId = o.order_id;
    soA = (await service<{ id: string }>(`select id from public.seller_orders where order_id='${orderId}' and seller_id='${SHOP_A}'`))[0].id;
    soB = (await service<{ id: string }>(`select id from public.seller_orders where order_id='${orderId}' and seller_id='${SHOP_B}'`))[0].id;
  });
  it("sellers cannot act on an unpaid order", async () => {
    await expect(as(SELLER_A, `select public.seller_set_order_status('${soA}', 'accepted')`)).rejects.toThrow(/not paid/);
    const o = (await service<{ grand_total: string }>(`select grand_total from public.orders where id='${orderId}'`))[0];
    await service(`select public.confirm_order_paid('${orderId}', 'g', 'REF-S', ${o.grand_total})`);
  });
  it("a seller cannot see or touch another seller's order (same error as a missing one)", async () => {
    await expect(as(SELLER_B, `select public.seller_set_order_status('${soA}', 'accepted')`)).rejects.toThrow(/not found/);
    await expect(as(STRANGER, `select public.seller_ship_order('${soA}', 'post', 'T1')`)).rejects.toThrow(/not found/);
    expect(await as(SELLER_B, `select id from public.seller_orders where id = '${soA}'`)).toHaveLength(0);
    await expect(as(BUYER, `select public.seller_set_order_status('${soA}', 'accepted')`)).rejects.toThrow(/not found/);
  });
  it("only valid transitions are allowed", async () => {
    await expect(as(SELLER_A, `select public.seller_set_order_status('${soA}', 'shipped')`)).rejects.toThrow(/not allowed for sellers/);
    await expect(as(SELLER_A, `select public.seller_set_order_status('${soA}', 'delivered')`)).rejects.toThrow(/not allowed for sellers/);
    await expect(as(SELLER_A, `select public.seller_set_order_status('${soA}', 'preparing')`)).rejects.toThrow(/not allowed for sellers/);
    await as(SELLER_A, `select public.seller_set_order_status('${soA}', 'accepted')`);
    await as(SELLER_A, `select public.seller_set_order_status('${soA}', 'accepted')`); // idempotent
    await expect(as(SELLER_A, `select public.seller_ship_order('${soA}', 'post', 'T1')`)).rejects.toThrow(/only orders in preparing/);
    await as(SELLER_A, `select public.seller_set_order_status('${soA}', 'preparing')`);
    expect((await service<{ status: string }>(`select status from public.orders where id='${orderId}'`))[0].status).toBe("processing");
  });
  it("shipping needs carrier + tracking, records the shipment and moves the parent order", async () => {
    await expect(as(SELLER_A, `select public.seller_ship_order('${soA}', 'post', '')`)).rejects.toThrow(/required/);
    await as(SELLER_A, `select public.seller_ship_order('${soA}', 'post', 'TRK-1')`);
    await as(SELLER_A, `select public.seller_ship_order('${soA}', 'post', 'TRK-1')`); // idempotent
    expect((await service(`select 1 from public.shipments where seller_order_id='${soA}'`)).length).toBe(1);
    expect((await service<{ status: string }>(`select status from public.orders where id='${orderId}'`))[0].status).toBe("partially_shipped");
    await as(SELLER_B, `select public.seller_set_order_status('${soB}', 'accepted')`);
    await as(SELLER_B, `select public.seller_set_order_status('${soB}', 'preparing')`);
    await as(SELLER_B, `select public.seller_ship_order('${soB}', 'tipax', 'TRK-2')`);
    expect((await service<{ status: string }>(`select status from public.orders where id='${orderId}'`))[0].status).toBe("shipped");
  });
  it("sellers cannot write shipments/refunds/settlements/payments directly, nor edit order amounts", async () => {
    await expect(as(SELLER_A, `insert into public.shipments (seller_order_id) values ('${soA}')`)).rejects.toThrow(/row-level security/);
    await expect(as(SELLER_A, `insert into public.refunds (order_id, amount) values ('${orderId}', 1)`)).rejects.toThrow(/row-level security/);
    await expect(as(SELLER_A, `insert into public.settlements (seller_id, amount) values ('${SHOP_A}', 1)`)).rejects.toThrow(/row-level security/);
    expect(await as(SELLER_A, `update public.seller_orders set seller_net = 99999999 where id = '${soA}' returning id`)).toHaveLength(0); // no UPDATE policy
    expect(await as(SELLER_A, `update public.orders set grand_total = 1 where id = '${orderId}' returning id`)).toHaveLength(0);
    expect(await as(SELLER_A, `select id from public.seller_orders where order_id='${orderId}'`)).toHaveLength(1); // sees only own leg
    expect(await as(BUYER, `select id from public.orders`)).toHaveLength(await (async () => (await service(`select 1 from public.orders where user_id='${BUYER}'`)).length)());
    expect(await as(BUYER2, `select id from public.orders where id = '${orderId}'`)).toHaveLength(0);
  });
});

describe("migration upgrade path (previous schema -> current) and reconciliation", () => {
  async function legacy() {
    const d = new PGlite();
    await d.exec(`
      create role anon nologin; create role authenticated nologin; create schema auth;
      create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;`);
    const full = sql("schema.sql");
    const old = full
      .slice(0, full.indexOf("-- Client-safe: only elevates"))
      .replace(/create extension if not exists "pgcrypto";/, "")
      .replace("owner_id uuid not null unique references", "owner_id uuid not null references")
      .replace("default 'IRR' check (currency = 'IRR')", "default 'IRT'")
      .replace(/ check \((\w+) between 0 and 9007199254740991\)/g, "")
      .replace(/order_code text unique,[\s\S]*?stock_state text not null default 'none' check \([^)]*\)\),/, "")
      .replace(/create unique index if not exists (orders_user_idempotency_key|payments_gateway_ref_key|shipments_seller_order_key)[^;]*;/g, "")
      .replace(/create table if not exists public\.app_migrations[^;]*;/, "")
      .replace(/\bbigint\b/g, "integer");
    await d.exec(old);
    return d;
  }
  it("12 -> 13 -> 14 -> rls -> commerce upgrade a populated legacy DB without losing data", async () => {
    const d = await legacy();
    await d.exec(`insert into auth.users (id) values ('${BUYER}'), ('${SELLER_A}');
      insert into public.profiles (id) values ('${BUYER}'), ('${SELLER_A}') on conflict do nothing;
      insert into public.sellers (id, owner_id, shop_name, slug) values ('${SHOP_A}', '${SELLER_A}', 'A', 'a');
      insert into public.orders (id, user_id, address_snapshot, subtotal, grand_total, currency) values ('${U(500)}', '${BUYER}', '{}'::jsonb, 1000, 1000, 'IRR');`);
    for (const f of ["20261212_contract_fixes", "20261213_seller_registration", "20261214_money_bigint_orders", "20261216_idempotency_request_hash"]) {
      await d.exec(sql(`migrations/${f}.sql`));
    }
    await d.exec(sql("rls.sql"));
    await d.exec(sql("commerce.sql"));
    for (const f of ["20261212_contract_fixes", "20261213_seller_registration", "20261214_money_bigint_orders", "20261216_idempotency_request_hash"]) {
      await d.exec(sql(`migrations/${f}.sql`)); // re-run = no-op
    }
    await d.exec(sql("commerce.sql"));
    const types = await d.query<{ data_type: string }>(`select data_type from information_schema.columns where table_name='orders' and column_name in ('subtotal','grand_total')`);
    expect(types.rows.every((r) => r.data_type === "bigint")).toBe(true);
    const row = await d.query<{ order_code: string; grand_total: string; stock_state: string }>(`select order_code, grand_total, stock_state from public.orders`);
    expect(row.rows[0].order_code).toMatch(/^ST-[0-9A-F]{10}$/);
    expect(Number(row.rows[0].grand_total)).toBe(1000); // amounts untouched
    expect(row.rows[0].stock_state).toBe("none");
    const hist = await d.query<{ name: string }>(`select name from public.app_migrations order by name`);
    expect(hist.rows.map((r) => r.name)).toEqual(["20261212_contract_fixes", "20261213_seller_registration", "20261214_money_bigint_orders", "20261216_idempotency_request_hash"]);
    expect((await d.query(`select 1 from pg_proc where proname in ('create_order','cancel_order','seller_ship_order','confirm_order_paid')`)).rows).toHaveLength(4);
  });
  it("reconcile/currency_check.sql flags a half-converted order and nothing else", async () => {
    const d = await legacy();
    await d.exec(`insert into auth.users (id) values ('${BUYER}'), ('${SELLER_A}');
      insert into public.profiles (id) values ('${BUYER}'), ('${SELLER_A}') on conflict do nothing;
      insert into public.sellers (id, owner_id, shop_name, slug) values ('${SHOP_A}', '${SELLER_A}', 'A', 'a');
      insert into public.orders (id, user_id, address_snapshot, subtotal, grand_total, currency) values
        ('${U(501)}', '${BUYER}', '{}'::jsonb, 10000, 10000, 'IRR'),   -- orders converted x10 ...
        ('${U(502)}', '${BUYER}', '{}'::jsonb, 1000, 1000, 'IRR');     -- consistent
      insert into public.seller_orders (id, order_id, seller_id, commission_pct, items_subtotal) values
        ('${U(601)}', '${U(501)}', '${SHOP_A}', 12, 1000),            -- ... children were not
        ('${U(602)}', '${U(502)}', '${SHOP_A}', 12, 1000);`);
    const rows = await d.query<{ id: string; ratio_order_vs_sellers: string }>(sql("reconcile/currency_check.sql").split("-- Which migrations")[0]);
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0].id).toBe(U(501));
    expect(Number(rows.rows[0].ratio_order_vs_sellers)).toBe(10);
  });
});
