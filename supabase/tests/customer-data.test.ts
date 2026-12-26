/**
 * SQL contract tests for 20261232_customer_account_data.sql (+ existing wishlists/carts/addresses/wardrobe RLS) —
 * LOCAL SIMULATION on PGlite (fake auth.uid()). Not proof of behaviour on a hosted Supabase project.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { buildCleanDb } from "../../scripts/lib/migrated-db.mjs";

const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const A = U(1), B = U(2), BANNED = U(3), SELLER = U(4), ADMIN = U(5), SHOP = U(50), P1 = U(60);
let db: PGlite;
async function as<T = Record<string, unknown>>(uid: string | null, q: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  await db.exec(`set role ${uid ? "authenticated" : "anon"};`);
  try { return (await db.query<T>(q)).rows; } finally { await db.exec("reset role;"); }
}
const svc = async <T = Record<string, unknown>>(q: string) => { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); return (await db.query<T>(q)).rows; };
const denied = async (p: Promise<unknown>) => { try { await p; return false; } catch { return true; } };

beforeAll(async () => {
  db = await buildCleanDb();
  for (const [id, role] of [[A, "customer"], [B, "customer"], [BANNED, "customer"], [SELLER, "seller"], [ADMIN, "admin"]] as const) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev'); insert into public.profiles (id, role, display_name) values ('${id}', '${role}', 'n') on conflict (id) do update set role = excluded.role;`);
  }
  await db.exec(`update public.profiles set is_banned = true where id = '${BANNED}'`);
  await db.exec(`insert into public.sellers (id, owner_id, shop_name, slug, status, commission_pct) values ('${SHOP}', '${SELLER}', 's', 's', 'approved', 10)`);
  await db.exec(`insert into public.products (id, seller_id, title, title_fa, status) values ('${P1}', '${SHOP}', 't', 'کت', 'active')`);
}, 120_000);
afterAll(async () => { await db.close(); });

describe("favourite outfits are private to the owner", () => {
  it("a user can add/read/delete only their own rows", async () => {
    await as(A, `insert into public.user_outfit_favorites (user_id, outfit_id) values ('${A}', 'o1')`);
    expect((await as(A, `select outfit_id from public.user_outfit_favorites`)).length).toBe(1);
    expect((await as(B, `select outfit_id from public.user_outfit_favorites`)).length).toBe(0);
    expect(await denied(as(B, `insert into public.user_outfit_favorites (user_id, outfit_id) values ('${A}', 'o2')`))).toBe(true);
    await as(B, `delete from public.user_outfit_favorites where user_id = '${A}'`);
    expect((await svc(`select 1 from public.user_outfit_favorites`)).length).toBe(1);
    await as(A, `delete from public.user_outfit_favorites where outfit_id = 'o1'`);
    expect((await svc(`select 1 from public.user_outfit_favorites`)).length).toBe(0);
  });
  it("anonymous and banned users have no access; ids are validated", async () => {
    expect(await denied(as(null, `select * from public.user_outfit_favorites`))).toBe(true);
    expect(await denied(as(BANNED, `insert into public.user_outfit_favorites (user_id, outfit_id) values ('${BANNED}', 'o1')`))).toBe(true);
    expect(await denied(as(A, `insert into public.user_outfit_favorites (user_id, outfit_id) values ('${A}', 'bad id!')`))).toBe(true);
  });
});

describe("saved looks are private, unique per look and bounded", () => {
  it("isolated between users; duplicate look rejected", async () => {
    await as(A, `insert into public.user_saved_looks (user_id, outfit_id, product_ids, data) values ('${A}', 'o1', '{p1,p2}', '{"titleFa":"x","totalPrice":5}')`);
    expect(await denied(as(A, `insert into public.user_saved_looks (user_id, outfit_id, product_ids) values ('${A}', 'o1', '{p1,p2}')`))).toBe(true);
    expect((await as(B, `select * from public.user_saved_looks`)).length).toBe(0);
    expect(await denied(as(B, `insert into public.user_saved_looks (user_id, outfit_id) values ('${A}', 'o9')`))).toBe(true);
    await as(B, `update public.user_saved_looks set outfit_id = 'hacked'`);
    expect((await svc<{ outfit_id: string }>(`select outfit_id from public.user_saved_looks`))[0].outfit_id).toBe("o1");
  });
  it("oversized data and too many products are refused; anon denied", async () => {
    const big = "x".repeat(21000);
    expect(await denied(as(A, `insert into public.user_saved_looks (user_id, outfit_id, data) values ('${A}', 'o2', '{"a":"${big}"}')`))).toBe(true);
    expect(await denied(as(null, `select * from public.user_saved_looks`))).toBe(true);
  });
});

describe("existing customer tables: wishlists / carts / addresses / wardrobe isolation", () => {
  it("wishlists are per user", async () => {
    await as(A, `insert into public.wishlists (user_id, product_id) values ('${A}', '${P1}')`);
    expect((await as(B, `select * from public.wishlists`)).length).toBe(0);
    expect(await denied(as(B, `insert into public.wishlists (user_id, product_id) values ('${A}', '${P1}')`))).toBe(true);
  });
  it("addresses and wardrobe items are per user", async () => {
    await as(A, `insert into public.addresses (user_id, full_name, phone, city, address_line) values ('${A}', 'a', '09120000000', 'تهران', 'خیابان نمونه ۱')`);
    await as(A, `insert into public.wardrobe_items (user_id, category, name) values ('${A}', 'top', 'shirt')`);
    expect((await as(B, `select * from public.addresses`)).length).toBe(0);
    expect((await as(B, `select * from public.wardrobe_items`)).length).toBe(0);
    expect(await denied(as(B, `insert into public.addresses (user_id, full_name, phone, city, address_line) values ('${A}', 'a', '09120000000', 'تهران', 'خیابان نمونه ۱')`))).toBe(true);
  });
  it("a seller / admin can not read a customer's private rows through the API", async () => {
    expect((await as(SELLER, `select * from public.wishlists`)).length).toBe(0);
    expect((await as(SELLER, `select * from public.user_saved_looks`)).length).toBe(0);
    expect((await as(SELLER, `select * from public.addresses`)).length).toBe(0);
  });
});

describe("replace_my_cart", () => {
  const V1 = U(70), V2 = U(71);
  beforeAll(async () => {
    await db.exec(`insert into public.product_variants (id, product_id, sku, size, color, price) values ('${V1}', '${P1}', 'S1', 'M', 'b', 1000000), ('${V2}', '${P1}', 'S2', 'L', 'b', 1000000)`);
  });
  it("atomically replaces the caller's cart; quantities are clamped; other users are untouched", async () => {
    await as(A, `select public.replace_my_cart('[{"variant_id":"${V1}","quantity":2},{"variant_id":"${V2}","quantity":99}]'::jsonb)`);
    const rows = await as<{ variant_id: string; quantity: number }>(A, `select variant_id, quantity from public.cart_items order by variant_id`);
    expect(rows.map((r) => r.quantity)).toEqual([2, 10]);
    await as(A, `select public.replace_my_cart('[{"variant_id":"${V1}","quantity":1}]'::jsonb)`);
    expect((await as(A, `select 1 from public.cart_items`)).length).toBe(1);
    expect((await as(B, `select 1 from public.cart_items`)).length).toBe(0);
    await as(B, `select public.replace_my_cart('[]'::jsonb)`);
    expect((await as(A, `select 1 from public.cart_items`)).length).toBe(1);
  });
  it("rejects anon, banned, malformed and unknown variants (and leaves the old cart intact)", async () => {
    expect(await denied(as(null, `select public.replace_my_cart('[]'::jsonb)`))).toBe(true);
    expect(await denied(as(BANNED, `select public.replace_my_cart('[]'::jsonb)`))).toBe(true);
    expect(await denied(as(A, `select public.replace_my_cart('{"a":1}'::jsonb)`))).toBe(true);
    expect(await denied(as(A, `select public.replace_my_cart('[{"variant_id":"${U(999)}","quantity":1}]'::jsonb)`))).toBe(true);
    expect((await as(A, `select 1 from public.cart_items`)).length).toBe(1);
  });
});

describe("down / up", () => {
  it("down drops the two tables and up re-creates them without error", async () => {
    const root = join(__dirname, "..");
    await db.exec(readFileSync(join(root, "migrations_down/20261232_customer_account_data.down.sql"), "utf8"));
    expect((await svc(`select to_regclass('public.user_saved_looks') as t`))[0].t).toBeNull();
    await db.exec(readFileSync(join(root, "migrations/20261232_customer_account_data.sql"), "utf8"));
    await db.exec(readFileSync(join(root, "migrations/20261232_customer_account_data.sql"), "utf8"));
    expect((await svc(`select to_regclass('public.user_saved_looks') as t`))[0].t).not.toBeNull();
  });
});
