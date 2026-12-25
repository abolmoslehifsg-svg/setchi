/**
 * Full-sequence + security-surface tests: schema.sql, rls.sql, commerce.sql and EVERY migration in filename order
 * (the order a production database that stopped at 20261224 will receive 20261225..20261227), with Supabase-style default privileges.
 * PGlite (Postgres 17 in WASM) + fake auth/storage schemas — this is NOT the production database and NOT PostgREST/Storage.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const root = resolve(__dirname, "..");
const sql = (f: string) => readFileSync(resolve(root, f), "utf8");
const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ADMIN = U(1), SA = U(4), SB = U(5), CUST = U(2);
const SHOP_A = U(101), SHOP_B = U(102);
// .applied-live.sql files are reconciliation markers, not replayable migrations.
const MIGRATIONS = readdirSync(resolve(root, "migrations")).filter((f) => f.endsWith(".sql") && !f.includes(".applied-live.")).sort();

let db: PGlite;
async function as<T = Record<string, unknown>>(uid: string | null, query: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  try { return (await db.query<T>(query)).rows; } finally { await db.exec("reset role;"); }
}
const service = async <T = Record<string, unknown>>(q: string) => { await db.exec(`reset role;`); return (await db.query<T>(q)).rows; };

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
    alter table storage.objects enable row level security;
    grant usage on schema public to anon, authenticated; grant usage on schema storage to anon, authenticated;
    -- Supabase default privileges for objects created in public (tables/functions/sequences are granted to the API roles)
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    grant select, insert, update, delete on all tables in schema storage to anon, authenticated;`);
  await db.exec(sql("schema.sql").replace(/create extension if not exists "pgcrypto";/, ""));
  await db.exec(sql("rls.sql"));
  await db.exec(sql("commerce.sql"));
  for (const m of MIGRATIONS) await db.exec(sql(`migrations/${m}`));
  for (const [id, role] of [[ADMIN, "admin"], [CUST, "customer"], [SA, "seller"], [SB, "seller"]] as const) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev'); insert into public.profiles (id, role) values ('${id}', '${role}') on conflict (id) do update set role = excluded.role;`);
  }
  await db.exec(`insert into public.sellers (id, owner_id, shop_name, slug, status, commission_pct) values
    ('${SHOP_A}', '${SA}', 'A', 'a', 'approved', 10), ('${SHOP_B}', '${SB}', 'B', 'b', 'approved', 10);`);
}, 120_000);

describe("migration sequence", () => {
  it("includes the three migrations production is missing, in order", () => {
    const i = (p: string) => MIGRATIONS.findIndex((m) => m.startsWith(p));
    expect(i("20261224")).toBeGreaterThan(-1);
    expect(i("20261225")).toBeGreaterThan(i("20261224"));
    expect(i("20261226")).toBeGreaterThan(i("20261225"));
    expect(i("20261227")).toBeGreaterThan(i("20261226"));
  });
  it("is re-runnable: the last three migrations can be applied again without error or data loss", async () => {
    await db.exec(`insert into public.categories (slug, name_fa) values ('x-cat', 'x') on conflict do nothing;`);
    for (const m of MIGRATIONS.slice(-4)) await db.exec(sql(`migrations/${m}`));
    expect((await service<{ n: number }>(`select count(*)::int as n from public.categories where slug = 'x-cat'`))[0].n).toBe(1);
  });
});

describe("function surface", () => {
  it("every SECURITY DEFINER function in public pins search_path", async () => {
    const rows = await service<{ proname: string }>(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`);
    expect(rows.map((r) => r.proname)).toEqual([]);
  });
  it("anon can execute only an explicit allowlist of SECURITY DEFINER functions", async () => {
    const rows = await service<{ proname: string }>(`select distinct p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute') order by 1`);
    // Public storefront reads that are meant for signed-out visitors. Anything else callable by anon is a finding.
    // my_role/my_is_banned/is_admin & co. only read the CALLER's own row via auth.uid() (NULL for anon) and are needed by RLS policies;
    // search_storefront_products/search_products are the public search.
    const ALLOW = new Set(["search_products", "search_storefront_products", "my_role", "my_is_banned", "is_admin", "is_not_banned", "owns_seller", "seller_is_approved", "seller_is_listed", "_order_is_paid_state", "cms_get_published", "record_visit", "comment_vote_counts"]);
    expect(rows.map((r) => r.proname).filter((n) => !ALLOW.has(n))).toEqual([]);
  });
  it("seller RPC inventory: all exist, authenticated yes, anon no", async () => {
    const names = ["seller_save_product", "seller_list_products", "seller_get_product", "seller_set_product_inactive", "seller_dashboard_stats", "seller_list_orders", "seller_set_order_status", "seller_ship_order", "admin_review_product"];
    for (const n of names) {
      const r = await service<{ a: boolean; n: boolean }>(`select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) as a, bool_or(has_function_privilege('anon', p.oid, 'execute')) as n
        from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = '${n}'`);
      expect(r[0].a, `${n} missing or not executable by authenticated`).toBe(true);
      expect(r[0].n, `${n} must not be callable by anon`).toBe(false);
    }
  });
});

describe("role protection and storefront_stock", () => {
  it("a seller cannot promote themselves (profiles.role) through the API", async () => {
    for (const q of [`update public.profiles set role = 'admin' where id = '${SA}'`, `update public.profiles set role = 'super_admin' where id = '${SA}'`]) {
      await as(SA, q).catch(() => undefined);
      expect((await service<{ role: string }>(`select role from public.profiles where id = '${SA}'`))[0].role).toBe("seller");
    }
  });
  it("storefront_stock runs as the invoker and exposes no private seller inventory", async () => {
    const opt = await service<{ reloptions: string[] | null }>(`select reloptions from pg_class where oid = 'public.storefront_stock'::regclass`);
    expect(opt[0].reloptions ?? []).toContain("security_invoker=true");
    const lit = (o: unknown) => `$j$${JSON.stringify(o)}$j$::jsonb`;
    const mk = (status: string, title: string) => ({ seller_id: SHOP_A, title_fa: title, status, category_slug: "hoodie", images: [], variants: [{ size: "M", color: "Black", price_irr: 1000, quantity: 3 }] });
    const pub = (await as<{ r: { product_id: string } }>(ADMIN, `select public.admin_save_product(${lit(mk("active", "کالای عمومی"))}) as r`))[0].r.product_id;
    const priv = (await as<{ r: { product_id: string } }>(ADMIN, `select public.admin_save_product(${lit(mk("draft", "پیش‌نویس"))}) as r`))[0].r.product_id;
    for (const who of [null, CUST, SB]) {
      const rows = await as<{ product_id: string; available: number }>(who, `select * from public.storefront_stock`);
      expect(rows.map((r) => r.product_id)).toEqual([pub]); // only the active product of an approved seller; never the draft
      expect(rows[0].available).toBe(3);
      expect(Object.keys(rows[0]).sort()).toEqual(["available", "product_id", "variant_id"]);
    }
    expect(priv).not.toBe(pub);
  });
});

describe("frontend RPC contract", () => {
  it("every rpc() name used by src/ exists in the database after all migrations", async () => {
    const files: string[] = [];
    const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = resolve(d, e.name); if (e.isDirectory()) walk(f); else if (/\.tsx?$/.test(e.name) && !/\.test\./.test(e.name)) files.push(f); } };
    walk(resolve(root, "..", "src"));
    const names = [...new Set(files.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/(?:\.rpc\(\s*|\bcall<[^>]*>\(\s*\w+,\s*)"([a-z_]+)"/g)].map((m) => m[1])))].sort();
    expect(names.length).toBeGreaterThan(8);
    const have = new Set((await service<{ proname: string }>(`select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`)).map((r) => r.proname));
    expect(names.filter((n) => !have.has(n))).toEqual([]);
  });
  it("every rpc() call passes only parameter names the database function declares", async () => {
    const files: string[] = [];
    const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = resolve(d, e.name); if (e.isDirectory()) walk(f); else if (/\.tsx?$/.test(e.name) && !/\.test\./.test(e.name)) files.push(f); } };
    walk(resolve(root, "..", "src"));
    const decl = new Map<string, string[][]>();
    for (const r of await service<{ proname: string; a: string[] | null }>(`select proname, proargnames as a from pg_proc where pronamespace = 'public'::regnamespace`)) decl.set(r.proname, [...(decl.get(r.proname) ?? []), r.a ?? []]);
    const problems: string[] = [];
    let checked = 0;
    for (const f of files) {
      for (const m of readFileSync(f, "utf8").matchAll(/(?:\.rpc\(\s*|\bcall<[^>]*>\(\s*\w+,\s*)"([a-z_]+)"(?:,\s*\{([^}]*)\})?/g)) {
        const keys = [...(m[2] ?? "").matchAll(/\b(p_[a-z_]+)\s*:/g)].map((k) => k[1]);
        checked += 1;
        if (!decl.get(m[1])?.some((names) => keys.every((k) => names.includes(k)))) problems.push(`${f.split("/src/")[1]}: ${m[1]}(${keys.join(", ")})`);
      }
    }
    expect(checked).toBeGreaterThan(12);
    expect(problems).toEqual([]);
  });
});

describe("rollback script for 20261228", () => {
  it("applies on a migrated database, re-introduces the old behaviour, and 20261228 can be re-applied", async () => {
    const down = sql("migrations_down/20261228_seller_security_hardening.down.sql");
    const up = sql("migrations/20261228_seller_security_hardening.sql");
    await db.exec(down);
    // old behaviour is back: a seller-style direct INSERT as pending_review is no longer rejected by the guard
    const guard = await service<{ src: string }>(`select pg_get_functiondef('public.products_guard_seller_changes'::regproc) as src`);
    expect(guard[0].src).toContain("sellers can only create draft or pending_review products");
    expect((await service<{ n: number }>(`select count(*)::int as n from public.app_migrations where name = '20261228_seller_security_hardening'`))[0].n).toBe(0);
    await db.exec(up);
    const again = await service<{ src: string }>(`select pg_get_functiondef('public.products_guard_seller_changes'::regproc) as src`);
    expect(again[0].src).toContain("can only create draft products directly");
  });
});

