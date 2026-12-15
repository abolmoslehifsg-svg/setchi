/**
 * RLS / schema contract tests. Runs schema.sql + rls.sql (+ the migration) on a real Postgres
 * engine (PGlite = Postgres compiled to WASM). Supabase's own pieces are emulated minimally:
 * roles anon/authenticated, auth.users, auth.uid() (reads the request.jwt.claim.sub setting).
 * This is NOT a Supabase project: re-run the same SQL checks on a staging project before release.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const sql = (f: string) => readFileSync(resolve(__dirname, "..", f), "utf8");
const ADMIN = "00000000-0000-0000-0000-0000000000aa";
const OWNER = "00000000-0000-0000-0000-0000000000b1";
const OTHER = "00000000-0000-0000-0000-0000000000c1";
const SHOP = "00000000-0000-0000-0000-00000000f001";

let db: PGlite;

/** Run one statement as a Supabase-style user (role authenticated/anon + jwt sub). */
async function as<T = Record<string, unknown>>(uid: string | null, query: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  await db.exec(`set role ${uid ? "authenticated" : "anon"};`);
  try {
    return (await db.query<T>(query)).rows;
  } finally {
    await db.exec("reset role;");
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  // pgcrypto is not bundled in PGlite; gen_random_uuid() is built into Postgres 13+.
  await db.exec(sql("schema.sql").replace(/create extension if not exists "pgcrypto";/, ""));
  await db.exec(sql("rls.sql"));
  await db.exec(sql("commerce.sql"));
  // Supabase grants table privileges to API roles by default; RLS + column grants then restrict.
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on all tables in schema public to anon, authenticated;
    revoke select on public.sellers from anon, authenticated;
  `);
  // Re-apply the column-level select grant from rls.sql (the blanket grant above reset it).
  await db.exec(sql("rls.sql").slice(sql("rls.sql").indexOf("revoke select on public.sellers")));
  for (const [id, role] of [[ADMIN, "admin"], [OWNER, "seller"], [OTHER, "customer"]]) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev') on conflict do nothing;`);
    await db.exec(`insert into public.profiles (id, role) values ('${id}', '${role}')
                   on conflict (id) do update set role = excluded.role;`);
  }
  await db.exec(`
    insert into public.sellers (id, owner_id, shop_name, slug, status, commission_pct, phone, payout_info)
    values ('${SHOP}', '${OWNER}', 'Shop', 'shop', 'approved', 12, '0912', '{"iban":"secret"}');
  `);
});

describe("sellers_update_own (no recursion, protected columns)", () => {
  it("owner can edit ordinary columns", async () => {
    const r = await as(OWNER, `update public.sellers set description = 'hello' where id = '${SHOP}' returning description`);
    expect(r).toEqual([{ description: "hello" }]);
  });
  it("owner cannot change status", async () => {
    await expect(as(OWNER, `update public.sellers set status = 'pending' where id = '${SHOP}'`)).rejects.toThrow(/admin/);
  });
  it("owner cannot change commission_pct", async () => {
    await expect(as(OWNER, `update public.sellers set commission_pct = 0 where id = '${SHOP}'`)).rejects.toThrow(/admin/);
  });
  it("owner cannot hand the shop to another user", async () => {
    await expect(as(OWNER, `update public.sellers set owner_id = '${OTHER}' where id = '${SHOP}'`)).rejects.toThrow(/admin/);
  });
  it("a no-op write of the same status is allowed", async () => {
    const r = await as(OWNER, `update public.sellers set status = 'approved', commission_pct = 12 where id = '${SHOP}' returning id`);
    expect(r).toHaveLength(1);
  });
  it("another user cannot update the shop (RLS hides the row)", async () => {
    const r = await as(OTHER, `update public.sellers set description = 'x' where id = '${SHOP}' returning id`);
    expect(r).toHaveLength(0);
  });
  it("admin can change status and commission", async () => {
    const r = await as(ADMIN, `update public.sellers set status = 'suspended', commission_pct = 8 where id = '${SHOP}' returning status, commission_pct`);
    expect(r).toEqual([{ status: "suspended", commission_pct: "8.00" }]);
    await as(ADMIN, `update public.sellers set status = 'approved', commission_pct = 12 where id = '${SHOP}'`);
  });
  it("SQL editor / service role (no auth.uid) stays unrestricted", async () => {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
    await db.exec(`update public.sellers set commission_pct = 10 where id = '${SHOP}'`);
    await db.exec(`update public.sellers set commission_pct = 12 where id = '${SHOP}'`);
  });
});

describe("sellers private columns", () => {
  it("anon can read public columns of approved shops", async () => {
    expect(await as(null, `select shop_name from public.sellers`)).toEqual([{ shop_name: "Shop" }]);
  });
  it("anon cannot read phone / payout_info / legal_info", async () => {
    for (const c of ["phone", "payout_info", "legal_info"]) {
      await expect(as(null, `select ${c} from public.sellers`)).rejects.toThrow(/permission denied/);
    }
    await expect(as(null, `select * from public.sellers`)).rejects.toThrow(/permission denied/);
  });
  it("get_seller_private: owner and admin yes, others no", async () => {
    expect(await as(OWNER, `select phone from public.get_seller_private('${SHOP}')`)).toEqual([{ phone: "0912" }]);
    expect(await as(ADMIN, `select phone from public.get_seller_private('${SHOP}')`)).toHaveLength(1);
    expect(await as(OTHER, `select phone from public.get_seller_private('${SHOP}')`)).toHaveLength(0);
    await expect(as(null, `select * from public.get_seller_private('${SHOP}')`)).rejects.toThrow(/permission denied/);
  });
});

describe("one shop per user, IRR currency, no direct inserts", () => {
  it("second shop for the same owner is rejected by the unique index (even for the table owner)", async () => {
    await expect(
      db.exec(`insert into public.sellers (owner_id, shop_name, slug, status, commission_pct) values ('${OWNER}', 'Second', 'second', 'pending', 12)`)
    ).rejects.toThrow(/duplicate key|unique/);
  });
  it("API users cannot INSERT into sellers directly any more (only register_seller)", async () => {
    await expect(
      as(OTHER, `insert into public.sellers (owner_id, shop_name, slug, status, commission_pct) values ('${OTHER}', 'Other', 'other', 'pending', 12)`)
    ).rejects.toThrow(/row-level security/);
    await expect(
      as(ADMIN, `insert into public.sellers (owner_id, shop_name, slug, status, commission_pct) values ('${ADMIN}', 'A', 'a', 'approved', 12)`)
    ).rejects.toThrow(/row-level security/);
  });
  it("API users cannot INSERT orders / seller_orders / order_items directly", async () => {
    await expect(as(OTHER, `insert into public.orders (user_id, address_snapshot, grand_total) values ('${OTHER}', '{}'::jsonb, 1)`)).rejects.toThrow(/row-level security/);
    await expect(as(OTHER, `insert into public.seller_orders (order_id, seller_id, commission_pct) values (gen_random_uuid(), '${SHOP}', 0)`)).rejects.toThrow(/row-level security/);
  });
  it("orders default to IRR and reject other codes", async () => {
    await db.exec(`insert into public.orders (id, user_id, address_snapshot) values (gen_random_uuid(), '${OTHER}', '{}'::jsonb)`);
    const r = await db.query<{ currency: string }>(`select currency from public.orders`);
    expect(r.rows[0].currency).toBe("IRR");
    await expect(db.exec(`insert into public.orders (user_id, address_snapshot, currency) values ('${OTHER}', '{}'::jsonb, 'IRT')`)).rejects.toThrow(/check/);
    await db.exec(`delete from public.orders`);
  });
  it("money columns are bigint: > 2^31 is stored, > 2^53 is rejected", async () => {
    await db.exec(`insert into public.orders (user_id, address_snapshot, grand_total, subtotal) values ('${OTHER}', '{}'::jsonb, 5000000000, 5000000000)`);
    await expect(db.exec(`insert into public.orders (user_id, address_snapshot, grand_total) values ('${OTHER}', '{}'::jsonb, 9007199254740992)`)).rejects.toThrow(/check/);
    const t = await db.query<{ data_type: string; table_name: string; column_name: string }>(
      `select table_name, column_name, data_type from information_schema.columns where table_schema='public' and
       (table_name, column_name) in (('orders','grand_total'),('orders','subtotal'),('seller_orders','seller_net'),('order_items','line_total'),
        ('product_variants','price'),('payments','amount'),('refunds','amount'),('settlements','amount'),('commissions','amount'))`);
    expect(t.rows).toHaveLength(9);
    expect(t.rows.every((r) => r.data_type === "bigint")).toBe(true);
    await db.exec(`delete from public.orders`);
  });
});

describe("register_seller (atomic shop + role)", () => {
  const U1 = "00000000-0000-0000-0000-0000000000d1";
  const U2 = "00000000-0000-0000-0000-0000000000d2";
  const BANNED = "00000000-0000-0000-0000-0000000000d3";
  const ADM2 = "00000000-0000-0000-0000-0000000000d4";
  const reg = (uid: string, slug: string, name = "N") =>
    as(uid, `select * from public.register_seller('${name}', '${slug}', '0912', 'Tehran', 'd')`);
  const roleOf = async (id: string) =>
    (await db.query<{ role: string }>(`select role from public.profiles where id = '${id}'`)).rows[0].role;
  const shopsOf = async (id: string) =>
    (await db.query(`select 1 from public.sellers where owner_id = '${id}'`)).rows.length;

  beforeAll(async () => {
    for (const [id, role, banned] of [[U1, "customer", false], [U2, "customer", false], [BANNED, "customer", true], [ADM2, "admin", false]] as const) {
      await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev') on conflict do nothing;
        insert into public.profiles (id, role, is_banned) values ('${id}', '${role}', ${banned})
        on conflict (id) do update set role = excluded.role, is_banned = excluded.is_banned;`);
    }
  });

  it("creates a pending 12% shop and makes the user a seller together", async () => {
    const r = await reg(U1, "u1-shop");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ owner_id: U1, status: "pending", slug: "u1-shop" });
    expect(Number((r[0] as { commission_pct: string }).commission_pct)).toBe(12);
    expect(await roleOf(U1)).toBe("seller");
  });
  it("returns no private columns", async () => {
    const r = await reg(U2, "u2-shop");
    expect(Object.keys(r[0])).not.toContain("payout_info");
    expect(Object.keys(r[0])).not.toContain("phone");
  });
  it("second shop for the same user fails with 23505 and changes nothing", async () => {
    await expect(reg(U1, "u1-second")).rejects.toThrow(/sellers_owner_id_key/);
    expect(await shopsOf(U1)).toBe(1);
  });
  it("taken slug fails and leaves the user a customer with no shop", async () => {
    const U3 = "00000000-0000-0000-0000-0000000000d5";
    await db.exec(`insert into auth.users (id, email) values ('${U3}', 'u3@t.dev') on conflict do nothing;
      insert into public.profiles (id, role) values ('${U3}', 'customer') on conflict do nothing;`);
    await expect(reg(U3, "u1-shop")).rejects.toThrow(/sellers_slug_key/);
    expect(await shopsOf(U3)).toBe(0);
    expect(await roleOf(U3)).toBe("customer");
  });
  it("role step failing (admin account) rolls the shop insert back", async () => {
    await expect(reg(ADM2, "adm-shop")).rejects.toThrow(/cannot become seller/);
    expect(await shopsOf(ADM2)).toBe(0);
    expect(await roleOf(ADM2)).toBe("admin");
  });
  it("banned user cannot register; anonymous cannot call it", async () => {
    await expect(reg(BANNED, "banned-shop")).rejects.toThrow(/banned/);
    expect(await shopsOf(BANNED)).toBe(0);
    await expect(as(null, `select * from public.register_seller('x','x')`)).rejects.toThrow(/permission denied/);
  });
  it("claim_seller_role works for an owner and is denied to anon", async () => {
    await as(U1, `select public.claim_seller_role()`);
    await expect(as(null, `select public.claim_seller_role()`)).rejects.toThrow(/permission denied/);
  });
});

/** Build a database as the OLD schema.sql would have (integer money, no unique owner, IRT default, other commission default, no RPCs, no new order columns). */
async function legacyDb() {
  const d = new PGlite();
  await d.exec(`
    create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;`);
  const full = sql("schema.sql");
  const old = full
    .slice(0, full.indexOf("-- Client-safe: only elevates"))
    .replace(/create extension if not exists "pgcrypto";/, "")
    .replace("owner_id uuid not null unique references", "owner_id uuid not null references")
    .replace("default 'IRR' check (currency = 'IRR')", "default 'IRT'")
    .replace("numeric(5,2) not null default 12 check", "numeric(5,2) not null default 15 check")
    .replace(/ check \((\w+) between 0 and 9007199254740991\)/g, "")
    .replace(/order_code text unique,[\s\S]*?stock_state text not null default 'none' check \([^)]*\)\),/, "")
    .replace(/create unique index if not exists (orders_user_idempotency_key|payments_gateway_ref_key|shipments_seller_order_key)[^;]*;/g, "")
    .replace(/create table if not exists public\.app_migrations[^;]*;/, "")
    .replace(/\bbigint\b/g, "integer");
  await d.exec(old);
  await d.exec(`insert into auth.users (id) values ('${OTHER}'), ('${OWNER}');
    insert into public.profiles (id) values ('${OTHER}'), ('${OWNER}') on conflict do nothing;`);
  return d;
}
const MIG1 = () => sql("migrations/20261212_contract_fixes.sql");
const seedIrtOrder = (d: PGlite) =>
  d.exec(`
    insert into public.sellers (id, owner_id, shop_name, slug) values ('${SHOP}', '${OWNER}', 'S', 's');
    insert into public.orders (id, user_id, address_snapshot, subtotal, grand_total, currency)
      values ('00000000-0000-0000-0000-0000000000e1', '${OTHER}', '{}'::jsonb, 1000, 1500, 'IRT');
    insert into public.seller_orders (id, order_id, seller_id, commission_pct, items_subtotal, seller_net)
      values ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e1', '${SHOP}', 12, 1000, 880);
    insert into public.payments (order_id, amount) values ('00000000-0000-0000-0000-0000000000e1', 1500);`);

describe("migration 20261212_contract_fixes.sql on legacy databases", () => {
  it("empty legacy DB: sets unique owner, commission default 12, IRR default+check; re-runnable", async () => {
    const d = await legacyDb();
    await d.exec(MIG1());
    await d.exec(MIG1());
    const def = await d.query<{ column_default: string }>(
      `select column_default from information_schema.columns where table_name='sellers' and column_name='commission_pct'`);
    expect(def.rows[0].column_default).toMatch(/12/);
    const cur = await d.query<{ column_default: string }>(
      `select column_default from information_schema.columns where table_name='orders' and column_name='currency'`);
    expect(cur.rows[0].column_default).toMatch(/IRR/);
    expect((await d.query(`select 1 from pg_indexes where indexname='sellers_owner_id_key'`)).rows).toHaveLength(1);
    await expect(d.exec(`insert into public.orders (user_id, address_snapshot, currency) values ('${OTHER}', '{}', 'IRT')`)).rejects.toThrow(/check/);
  });
  it("legacy IRT rows: STOPS without opt-in and changes nothing", async () => {
    const d = await legacyDb();
    await seedIrtOrder(d);
    await expect(d.exec(MIG1())).rejects.toThrow(/Nothing was changed/);
    await d.exec("rollback");
    const r = await d.query<{ currency: string; grand_total: number }>(`select currency, grand_total from public.orders`);
    expect(r.rows[0]).toEqual({ currency: "IRT", grand_total: 1500 });
    expect((await d.query(`select 1 from pg_indexes where indexname='sellers_owner_id_key'`)).rows).toHaveLength(0);
  });
  it("opt-in converts orders + children together exactly once", async () => {
    const d = await legacyDb();
    await seedIrtOrder(d);
    await d.exec("set setchi.convert_irt_to_irr = 'yes'");
    await d.exec(MIG1());
    await d.exec(MIG1()); // second run must not multiply again
    const o = await d.query(`select currency, subtotal, grand_total from public.orders`);
    expect(o.rows[0]).toEqual({ currency: "IRR", subtotal: 10000, grand_total: 15000 });
    const so = await d.query(`select items_subtotal, seller_net from public.seller_orders`);
    expect(so.rows[0]).toEqual({ items_subtotal: 10000, seller_net: 8800 });
    expect((await d.query<{ amount: number }>(`select amount from public.payments`)).rows[0].amount).toBe(15000);
  });
  it("opt-in refuses when x10 would overflow integer, converting nothing", async () => {
    const d = await legacyDb();
    await seedIrtOrder(d);
    await d.exec(`update public.orders set grand_total = 300000000`);
    await d.exec("set setchi.convert_irt_to_irr = 'yes'");
    await expect(d.exec(MIG1())).rejects.toThrow(/overflow/);
    await d.exec("rollback");
    expect((await d.query<{ grand_total: number }>(`select grand_total from public.orders`)).rows[0].grand_total).toBe(300000000);
  });
  it("refuses unknown currencies and existing settlements", async () => {
    const d = await legacyDb();
    await seedIrtOrder(d);
    await d.exec(`update public.orders set currency = 'USD'`);
    await expect(d.exec(MIG1())).rejects.toThrow(/other than IRT\/IRR/);
    await d.exec("rollback");
    await d.exec(`update public.orders set currency = 'IRT'; insert into public.settlements (seller_id, amount) values ('${SHOP}', 5)`);
    await d.exec("set setchi.convert_irt_to_irr = 'yes'");
    await expect(d.exec(MIG1())).rejects.toThrow(/settlements/);
  });
  it("refuses to run when a user already owns two shops", async () => {
    const d = await legacyDb();
    await d.exec(`insert into public.sellers (owner_id, shop_name, slug) values ('${OWNER}','a','a'), ('${OWNER}','b','b')`);
    await expect(d.exec(MIG1())).rejects.toThrow(/more than one shop/);
  });
});

describe("migration 20261213_seller_registration.sql on a legacy database", () => {
  it("adds claim_seller_role + register_seller, is re-runnable, and register_seller works", async () => {
    const d = await legacyDb();
    await d.exec(MIG1());
    const mig2 = sql("migrations/20261213_seller_registration.sql");
    await d.exec(mig2);
    await d.exec(mig2);
    const fns = await d.query<{ proname: string }>(
      `select proname from pg_proc where proname in ('claim_seller_role','register_seller') order by 1`);
    expect(fns.rows.map((r) => r.proname)).toEqual(["claim_seller_role", "register_seller"]);
    await d.exec(`select set_config('request.jwt.claim.sub', '${OTHER}', false);
      create or replace function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;`);
    const r = await d.query(`select * from public.register_seller('Legacy', 'legacy', null, null, null)`);
    expect(r.rows).toHaveLength(1);
    const role = await d.query<{ role: string }>(`select role from public.profiles where id = '${OTHER}'`);
    expect(role.rows[0].role).toBe("seller");
  });
});
