/**
 * Tests for supabase/reconcile/PRODUCTION_DRIFT_AUDIT.sql (the read-only production audit).
 * Runs against PGlite (Postgres 17 in WASM), NOT against Supabase. Proves: the script is read-only, its expectations are not stale,
 * it reports no problem on a clean fully-migrated database, and it reports MISSING / FAIL / UNEXPECTED (never PASS) for injected drift.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { generate, render } from "../../scripts/gen-drift-expectations.mjs";
import { buildCleanDb } from "../../scripts/lib/migrated-db.mjs";

const FILE = resolve(__dirname, "..", "reconcile", "PRODUCTION_DRIFT_AUDIT.sql");
const SCRIPT = readFileSync(FILE, "utf8");
const QUERY = SCRIPT.replace(/;\s*$/, "");
type Row = { sec: string; item: string; status: string; detail: string };

let db: PGlite;
beforeAll(async () => { db = await buildCleanDb(); }, 120_000);
afterAll(async () => { await db.close(); });

const audit = async () => (await db.query<Row>(QUERY)).rows;
/** Apply drift inside a transaction, audit, and always roll back. */
async function withDrift(ddl: string) {
  await db.exec("begin");
  try { await db.exec(ddl); return await audit(); } finally { await db.exec("rollback"); }
}
const find = (rows: Row[], sec: string, item: string) => rows.find((r) => r.sec.endsWith(sec) && r.item === item);

describe("read-only guarantee", () => {
  it("is a single SELECT (WITH ... SELECT) statement with no mutating or DDL keywords", () => {
    const code = SCRIPT.replace(/--[^\n]*/g, "").replace(/'(?:[^']|'')*'/g, "''");
    expect(code.trim().startsWith("with")).toBe(true);
    expect(code.replace(/;\s*$/, "")).not.toContain(";");
    for (const kw of ["insert", "update", "delete", "alter", "drop", "create", "truncate", "grant", "revoke", "merge", "copy", "vacuum", "set ", "execute", "do $"]) {
      expect(new RegExp(`\\b${kw.trim()}\\b`, "i").test(code), kw).toBe(false);
    }
  });
  it("runs inside a READ ONLY transaction", async () => {
    await db.exec("begin transaction read only");
    try { expect((await audit()).length).toBeGreaterThan(100); } finally { await db.exec("rollback"); }
  });
  it("leaves the database unchanged", async () => {
    const snap = async () => JSON.stringify((await db.query(`select (select count(*) from pg_proc) a, (select count(*) from pg_class) b, (select count(*) from pg_policy) c, (select count(*) from public.app_migrations) d`)).rows);
    const before = await snap(); await audit(); expect(await snap()).toBe(before);
  });
  it("prints structure and counts only — no personal data", async () => {
    await db.exec("begin");
    try {
      await db.exec(`insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000aa', 'leak-me@example.com');
        update public.profiles set role = 'admin', display_name = 'Secret Person', phone = '09120000000' where id = '00000000-0000-0000-0000-0000000000aa';`);
      const out = JSON.stringify(await audit());
      expect(out).not.toMatch(/leak-me|Secret Person|09120000000/);
    } finally { await db.exec("rollback"); }
  });
});

describe("expectations", () => {
  it("are not stale (regenerate with: node scripts/gen-drift-expectations.mjs)", async () => {
    expect(render(SCRIPT, await generate())).toBe(SCRIPT);
  });
  it("a clean, fully migrated database has no FAIL / MISSING / UNEXPECTED / WARNING and only known statuses", async () => {
    const rows = await audit();
    const bad = rows.filter((r) => ["FAIL", "MISSING", "UNEXPECTED", "WARNING"].includes(r.status));
    expect(bad.map((r) => `${r.status} ${r.sec} ${r.item} ${r.detail}`)).toEqual([]);
    expect(new Set(rows.map((r) => r.status))).toEqual(new Set(["INFO", "PASS", "MANUAL_CHECK"]));
    const sections = new Set(rows.map((r) => r.sec.replace(/^\d+ /, "")));
    for (const s of ["migration_history", "tables", "columns", "functions", "triggers", "rls_enabled", "policies", "storage_buckets", "storage_policies", "storefront_stock", "table_grants", "column_grants", "indexes", "constraints", "foreign_keys", "data_sanity"]) {
      expect(sections.has(s), s).toBe(true);
    }
  });
  it("covers the seller-critical objects explicitly", async () => {
    const rows = await audit();
    for (const [sec, item] of [["functions", "seller_save_product(p_product jsonb)"], ["functions", "admin_review_product(p_id uuid, p_approve boolean, p_note text)"], ["triggers", "products.products_guard_seller_changes"],
      ["triggers", "product_images.images_guard_seller_changes"], ["policies", "seller_orders.seller_orders_party"], ["storage_policies", "product_images_seller_insert"],
      ["columns", "products.review_note"], ["migration_history", "20261228_seller_security_hardening"]] as const) {
      expect(find(rows, sec, item)?.status, `${sec} ${item}`).toBe("PASS");
    }
  });
});

describe("injected drift is reported — and a missing object is never PASS", () => {
  const cases: [string, string, string, string, string][] = [
    ["missing policy", `drop policy products_seller_write on public.products`, "policies", "products.products_seller_write", "MISSING"],
    ["changed policy expression", `drop policy products_seller_write on public.products; create policy products_seller_write on public.products for insert with check (true)`, "policies", "products.products_seller_write", "FAIL"],
    ["missing function", `drop function public.seller_ship_order(uuid, text, text)`, "functions", "seller_ship_order(p_seller_order_id uuid, p_carrier text, p_tracking_code text)", "MISSING"],
    ["anon granted EXECUTE", `grant execute on function public.seller_save_product(jsonb) to anon`, "functions", "seller_save_product(p_product jsonb)", "FAIL"],
    ["PUBLIC granted EXECUTE", `grant execute on function public.admin_review_product(uuid, boolean, text) to public`, "functions", "admin_review_product(p_id uuid, p_approve boolean, p_note text)", "FAIL"],
    ["authenticated EXECUTE revoked", `revoke execute on function public.seller_list_orders(text, int, int) from authenticated`, "functions", "seller_list_orders(p_status text, p_limit integer, p_offset integer)", "FAIL"],
    ["search_path unpinned", `alter function public.seller_save_product(jsonb) reset search_path`, "functions", "seller_save_product(p_product jsonb)", "FAIL"],
    ["SECURITY DEFINER dropped", `alter function public.seller_save_product(jsonb) security invoker`, "functions", "seller_save_product(p_product jsonb)", "FAIL"],
    ["unexpected function", `create function public.evil() returns int language sql as 'select 1'`, "functions", "evil()", "UNEXPECTED"],
    ["missing trigger", `drop trigger products_guard_seller_changes on public.products`, "triggers", "products.products_guard_seller_changes", "MISSING"],
    ["trigger changed to AFTER", `drop trigger products_guard_seller_changes on public.products; create trigger products_guard_seller_changes after insert or update on public.products for each row execute function public.products_guard_seller_changes()`, "triggers", "products.products_guard_seller_changes", "FAIL"],
    ["trigger disabled", `alter table public.products disable trigger products_guard_seller_changes`, "triggers", "products.products_guard_seller_changes", "FAIL"],
    ["RLS disabled", `alter table public.products disable row level security`, "rls_enabled", "products", "FAIL"],
    ["storefront_stock runs as owner", `alter view public.storefront_stock set (security_invoker = false)`, "storefront_stock", "security_invoker option", "FAIL"],
    ["storefront_stock redefined", `create or replace view public.storefront_stock with (security_invoker = true) as select i.variant_id, v.product_id, i.quantity as available from public.inventory i join public.product_variants v on v.id = i.variant_id`, "storefront_stock", "view definition", "FAIL"],
    ["missing column", `alter table public.products drop column review_note`, "columns", "products.review_note", "MISSING"],
    ["wrong column type", `alter table public.profiles alter column display_name type varchar(50)`, "columns", "profiles.display_name", "FAIL"],
    ["unexpected column", `alter table public.products add column sneaky text`, "columns", "products.sneaky", "UNEXPECTED"],
    ["missing table", `drop table public.style_profiles cascade`, "tables", "style_profiles", "MISSING"],
    ["missing index", `drop index public.products_seller_external_ref_key`, "indexes", "products.products_seller_external_ref_key", "MISSING"],
    ["unexpected index", `create index sneaky_idx on public.products (title)`, "indexes", "products.sneaky_idx", "UNEXPECTED"],
    ["missing foreign key", `alter table public.products drop constraint products_seller_id_fkey`, "foreign_keys", "products.products_seller_id_fkey", "MISSING"],
    ["unexpected table grant", `grant delete on public.inventory to anon`, "table_grants", "inventory -> anon", "UNEXPECTED"],
    ["revoked table grant", `revoke select on public.products from authenticated`, "table_grants", "products -> authenticated", "FAIL"],
    ["unexpected column grant", `grant select (phone) on public.sellers to anon`, "column_grants", "sellers.phone -> anon SELECT", "UNEXPECTED"],
    ["missing storage policy", `drop policy product_images_seller_insert on storage.objects`, "storage_policies", "product_images_seller_insert", "MISSING"],
    ["weakened storage policy", `drop policy product_images_seller_insert on storage.objects; create policy product_images_seller_insert on storage.objects for insert to authenticated with check (bucket_id = 'product-images')`, "storage_policies", "product_images_seller_insert", "FAIL"],
    ["bucket made private", `update storage.buckets set public = false where id = 'product-images'`, "storage_buckets", "product-images", "FAIL"],
    ["missing bucket", `delete from storage.objects; delete from storage.buckets where id = 'style-photos'`, "storage_buckets", "style-photos", "MISSING"],
    ["missing migration record", `delete from public.app_migrations where name = '20261228_seller_security_hardening'`, "migration_history", "20261228_seller_security_hardening", "MISSING"],
    ["unknown migration record", `insert into public.app_migrations (name) values ('20269999_mystery')`, "migration_history", "20269999_mystery", "UNEXPECTED"],
  ];
  for (const [name, ddl, sec, item, want] of cases) {
    it(`${name} -> ${want}`, async () => {
      const row = find(await withDrift(ddl), sec, item);
      expect(row, `${sec} / ${item} not reported`).toBeDefined();
      expect(row!.status).toBe(want);
      expect(row!.status).not.toBe("PASS");
    });
  }
  it("data-sanity WARNING counts incomplete pending products (counts only)", async () => {
    const rows = await withDrift(`insert into public.sellers (id, owner_id, shop_name, slug, status, commission_pct) select '00000000-0000-0000-0000-0000000000b1', null, 'x', 'x', 'approved', 1 where false;
      insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000b2', 'b@t.dev');
      insert into public.sellers (id, owner_id, shop_name, slug, status, commission_pct) values ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000b2', 'S', 's', 'approved', 10);
      insert into public.products (seller_id, title, title_fa, status) values ('00000000-0000-0000-0000-0000000000b3', 't', 'تست', 'pending_review')`);
    const r = find(rows, "data_sanity", "pending_review products without an image");
    expect(r?.status).toBe("WARNING");
    expect(r?.detail).toMatch(/^1 product/);
  });
  it("summary row counts statuses and failures sort first", async () => {
    const rows = await withDrift(`drop policy products_seller_write on public.products`);
    expect(rows[0].sec).toBe("00 summary");
    expect(rows[0].detail).toMatch(/MISSING=1/);
    expect(rows[1].status).toBe("MISSING");
  });
});
