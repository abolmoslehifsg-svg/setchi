/**
 * Contract tests for supabase/reconcile/CATALOG_DIAGNOSTIC.sql (read-only "why is the storefront empty?" report).
 * LOCAL SIMULATION on PGlite — it proves the script's logic, not what production contains.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { buildCleanDb } from "../../scripts/lib/migrated-db.mjs";

const SCRIPT = readFileSync(resolve(__dirname, "..", "reconcile", "CATALOG_DIAGNOSTIC.sql"), "utf8");
const QUERY = SCRIPT.replace(/;\s*$/, "");
const SEED = JSON.parse(readFileSync(resolve(__dirname, "..", "seed", "sample_catalog.json"), "utf8"));
const OWNER = "00000000-0000-0000-0000-000000000004";
const SHOP = "00000000-0000-0000-0000-000000000101";

let db: PGlite;
beforeAll(async () => { db = await buildCleanDb(); }, 120_000);
afterAll(async () => { await db.close(); });

const report = async () => Object.fromEntries((await db.query<{ ord: number; value: string }>(QUERY)).rows.map((r) => [r.ord, r.value]));

describe("read-only guarantee", () => {
  it("is one SELECT without mutating or DDL keywords", () => {
    const code = SCRIPT.replace(/--[^\n]*/g, "").replace(/'(?:[^']|'')*'/g, "''");
    expect(code.trim().startsWith("with")).toBe(true);
    expect(code.replace(/;\s*$/, "")).not.toContain(";");
    for (const kw of ["insert", "update", "delete", "alter", "drop", "create", "truncate", "grant", "revoke", "merge", "copy", "vacuum", "execute"]) {
      expect(new RegExp(`\\b${kw}\\b`, "i").test(code), kw).toBe(false);
    }
  });
  it("runs inside a READ ONLY transaction", async () => {
    await db.exec("begin transaction read only");
    try { expect(Object.keys(await report()).length).toBeGreaterThan(10); } finally { await db.exec("rollback"); }
  });
});

describe("explains an empty catalog", () => {
  it("empty database: zero sellers/products, zero eligible", async () => {
    const r = await report();
    expect(r[10]).toBe("0"); expect(r[20]).toBe("0"); expect(r[41]).toBe("0");
    expect(r[60]).toBe("true"); expect(r[61]).toBe("true");
  });
  it("products imported for a seller that is not approved: eligible stays 0 and the cause is visible", async () => {
    await db.exec(`insert into auth.users (id, email) values ('${OWNER}', 'o@t.dev');
      insert into public.profiles (id, role) values ('${OWNER}', 'seller') on conflict (id) do update set role = 'seller';
      insert into public.sellers (id, owner_id, shop_name, slug, status, commission_pct) values ('${SHOP}', '${OWNER}', 'Shop', 'shop', 'approved', 10);`);
    await db.query(`select public.import_sample_catalog('${SHOP}', $j$${JSON.stringify(SEED)}$j$::jsonb, 'active')`);
    await db.exec(`update public.sellers set status = 'pending' where id = '${SHOP}'`);
    const r = await report();
    expect(r[11]).toBe("0");                 // no approved seller
    expect(Number(r[20])).toBe(SEED.products.length);
    expect(r[21]).toMatch(/active=12/);
    expect(r[23]).toBe(String(SEED.products.length)); // active but seller not approved
    expect(r[41]).toBe("0");                 // => empty storefront
  });
  it("after the seller is approved the same data becomes eligible, with images and stock", async () => {
    await db.exec(`update public.sellers set status = 'approved' where id = '${SHOP}'`);
    const r = await report();
    expect(r[41]).toBe(String(SEED.products.length));
    expect(r[42]).toBe(String(SEED.products.length));
    expect(r[43]).toBe(String(SEED.products.length));
    expect(r[22]).toBe(String(SEED.products.length)); // all identifiable as demo content
  });
  it("draft products and inactive variants are reported separately", async () => {
    await db.exec(`update public.products set status = 'draft' where external_ref = 'sample:p1'`);
    await db.exec(`update public.product_variants set is_active = false where product_id in (select id from public.products where external_ref = 'sample:p2')`);
    const r = await report();
    expect(r[21]).toMatch(/draft=1/);
    expect(r[32]).toBe("1");
    expect(r[41]).toBe(String(SEED.products.length - 2));
  });
  it("prints counts only (no personal data)", async () => {
    expect(JSON.stringify((await db.query(QUERY)).rows)).not.toMatch(/o@t\.dev/);
  });
});
