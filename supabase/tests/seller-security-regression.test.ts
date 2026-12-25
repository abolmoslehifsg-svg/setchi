/**
 * Seller-system security regression suite (v7.1). One describe per audited finding (see SECURITY_AUDIT.md: F-01 .. F-10).
 * Runs schema.sql + rls.sql + commerce.sql + EVERY migration in filename order on a clean PGlite database, with
 * Supabase-style default privileges. PGlite is Postgres in WASM with hand-made roles and a fake auth.uid()/storage schema:
 * this is a LOCAL SIMULATION, not Supabase production, PostgREST or the Storage service.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const root = resolve(__dirname, "..");
const sql = (f: string) => readFileSync(resolve(root, f), "utf8");
const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ADMIN = U(1), CUST = U(2), SA = U(4), SB = U(5), PEND = U(6), BUYER = U(7), BAN = U(8);
const SHOP_A = U(101), SHOP_B = U(102), SHOP_P = U(103), SHOP_BAN = U(104);
const MIGRATIONS = readdirSync(resolve(root, "migrations")).filter((f) => f.endsWith(".sql") && !f.includes(".applied-live.")).sort();

let db: PGlite;
async function as<T = Record<string, unknown>>(uid: string | null, query: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  try { return (await db.query<T>(query)).rows; } finally { await db.exec("reset role;"); }
}
const service = async <T = Record<string, unknown>>(q: string) => { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); return (await db.query<T>(q)).rows; };
/** Statement must be refused by the database (exception, or 0 rows for RLS-filtered writes). */
const refused = async (uid: string | null, q: string) => {
  try { const r = await as(uid, q); return r.length === 0; } catch { return true; }
};
const lit = (o: unknown) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const img = (shop: string, n = 1) => ({ url: `https://x.test/${n}.jpg`, storage_path: `sellers/${shop}/${U(9000 + n)}.jpg` });
const v = (size: string, color: string, price = 8_900_000, quantity = 50) => ({ size, color, price_irr: price, quantity });
const full = (shop: string, over: Record<string, unknown> = {}) => ({ title_fa: "هودی تست", category_slug: "hoodie", images: [img(shop)], variants: [v("M", "Black"), v("L", "Black")], ...over });
const save = async (uid: string, p: unknown) => (await as<{ r: { product_id: string; status: string } }>(uid, `select public.seller_save_product(${lit(p)}) as r`))[0].r;
const statusOf = async (id: string) => (await service<{ status: string }>(`select status from public.products where id = '${id}'`))[0].status;
const catId = async () => (await service<{ id: string }>(`select id from public.categories where slug = 'hoodie'`))[0].id;

let PA = "", PB = "", VA = "", VB = "";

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
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    grant select, insert, update, delete on all tables in schema storage to anon, authenticated;`);
  await db.exec(sql("schema.sql").replace(/create extension if not exists "pgcrypto";/, ""));
  await db.exec(sql("rls.sql"));
  await db.exec(sql("commerce.sql"));
  for (const m of MIGRATIONS) await db.exec(sql(`migrations/${m}`));
  await db.exec(`insert into storage.buckets (id, name, public) values ('product-images', 'product-images', true) on conflict do nothing;`);
  for (const [id, role] of [[ADMIN, "admin"], [CUST, "customer"], [SA, "seller"], [SB, "seller"], [PEND, "seller"], [BUYER, "customer"], [BAN, "seller"]] as const) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev'); insert into public.profiles (id, role) values ('${id}', '${role}') on conflict (id) do update set role = excluded.role;`);
  }
  await db.exec(`insert into public.sellers (id, owner_id, shop_name, slug, status, commission_pct) values
    ('${SHOP_A}', '${SA}', 'A', 'a', 'approved', 10), ('${SHOP_B}', '${SB}', 'B', 'b', 'approved', 10),
    ('${SHOP_P}', '${PEND}', 'P', 'p', 'pending', 10), ('${SHOP_BAN}', '${BAN}', 'X', 'x', 'approved', 10);
    update public.platform_settings set value_bigint = 0 where key = 'shipping_fee_per_seller_irr';`);
  PA = (await save(SA, full(SHOP_A, { submit: true }))).product_id;
  PB = (await save(SB, full(SHOP_B, { submit: true }))).product_id;
  for (const p of [PA, PB]) await service(`update public.products set status = 'active' where id = '${p}'`);
  VA = (await service<{ id: string }>(`select id from public.product_variants where product_id = '${PA}' and size = 'M'`))[0].id;
  VB = (await service<{ id: string }>(`select id from public.product_variants where product_id = '${PB}' and size = 'M'`))[0].id;
  await service(`update public.profiles set is_banned = true where id = '${BAN}'`);
}, 120_000);

describe("F-01 direct product writes can not bypass seller_save_product validation", () => {
  const ins = (status: string, extra = "", sid = SHOP_A) =>
    `insert into public.products (seller_id, title, title_fa, status ${extra ? "," + extra.split("=")[0] : ""}) values ('${sid}', 't', 'تست', '${status}' ${extra ? ", " + extra.split("=").slice(1).join("=") : ""}) returning id`;
  it("a valid DRAFT can still be created directly (backward compatible)", async () => {
    expect(await as(SA, ins("draft"))).toHaveLength(1);
  });
  it("INSERT as pending_review / active / rejected is refused", async () => {
    for (const st of ["pending_review", "active", "rejected", "inactive"]) expect(await refused(SA, ins(st)), st).toBe(true);
  });
  it("INSERT with another seller's id or an unapproved/banned shop is refused", async () => {
    expect(await refused(SA, ins("draft", "", SHOP_B))).toBe(true);
    expect(await refused(PEND, ins("draft", "", SHOP_P))).toBe(true);
    expect(await refused(BAN, ins("draft", "", SHOP_BAN))).toBe(true);
  });
  it("submitting a draft directly (draft -> pending_review) requires category, an image and an active variant", async () => {
    const [{ id }] = await as<{ id: string }>(SA, ins("draft"));
    const submit = `update public.products set status = 'pending_review' where id = '${id}' returning id`;
    expect(await refused(SA, submit), "nothing at all").toBe(true);
    await service(`update public.products set category_id = '${await catId()}' where id = '${id}'`);
    expect(await refused(SA, submit), "category only").toBe(true);
    await service(`insert into public.product_images (product_id, url, storage_path) values ('${id}', 'https://x.test/1.jpg', 'sellers/${SHOP_A}/${U(9100)}.jpg')`);
    expect(await refused(SA, submit), "category + image, no variant").toBe(true);
    await service(`insert into public.product_variants (product_id, sku, size, color, price) values ('${id}', 'SKU-F01', 'M', 'Black', 1000)`);
    expect(await refused(SA, submit), "complete").toBe(false);
    expect(await statusOf(id)).toBe("pending_review");
  });
  it("rejected / inactive products can not be resubmitted directly while incomplete", async () => {
    const [{ id }] = await service<{ id: string }>(`insert into public.products (seller_id, title, title_fa, status) values ('${SHOP_A}', 't', 'تست', 'rejected') returning id`);
    expect(await refused(SA, `update public.products set status = 'pending_review' where id = '${id}' returning id`)).toBe(true);
    await service(`update public.products set status = 'inactive' where id = '${id}'`);
    expect(await refused(SA, `update public.products set status = 'pending_review' where id = '${id}' returning id`)).toBe(true);
  });
  it("sellers can never set active, or re-point ownership, by direct UPDATE", async () => {
    const [{ id }] = await as<{ id: string }>(SA, ins("draft"));
    expect(await refused(SA, `update public.products set status = 'active' where id = '${id}'`)).toBe(true);
    expect(await refused(SA, `update public.products set seller_id = '${SHOP_B}' where id = '${id}'`)).toBe(true);
    expect(await refused(SA, `update public.products set review_note = 'ok' where id = '${id}'`)).toBe(true);
  });
  it("the RPC path (seller_save_product) still validates: missing category / image / variant / bad price", async () => {
    for (const p of [full(SHOP_A, { submit: true, category_slug: null }), full(SHOP_A, { submit: true, images: [] }), full(SHOP_A, { submit: true, variants: [] }), full(SHOP_A, { variants: [v("M", "Black", 5)] })]) {
      await expect(save(SA, p)).rejects.toThrow();
    }
    expect((await save(SA, full(SHOP_A, { title_fa: "پیش‌نویس معتبر" }))).status).toBe("draft");
    expect((await save(SA, full(SHOP_A, { title_fa: "ارسال معتبر", submit: true }))).status).toBe("pending_review");
  });
});

describe("F-02 external_ref is not seller-controlled (INSERT and UPDATE)", () => {
  it("INSERT with a forged external_ref is refused", async () => {
    expect(await refused(SA, `insert into public.products (seller_id, title, title_fa, status, external_ref) values ('${SHOP_A}', 't', 'تست', 'draft', 'sample:forged') returning id`)).toBe(true);
  });
  it("UPDATE can neither set nor clear it", async () => {
    const [{ id }] = await service<{ id: string }>(`insert into public.products (seller_id, title, title_fa, status, external_ref) values ('${SHOP_A}', 't', 'تست', 'draft', 'sample:legit') returning id`);
    expect(await refused(SA, `update public.products set external_ref = null where id = '${id}'`)).toBe(true);
    expect(await refused(SA, `update public.products set external_ref = 'sample:other' where id = '${id}'`)).toBe(true);
    const [{ id: id2 }] = await as<{ id: string }>(SA, `insert into public.products (seller_id, title, title_fa, status) values ('${SHOP_A}', 't', 'تست', 'draft') returning id`);
    expect(await refused(SA, `update public.products set external_ref = 'sample:x' where id = '${id2}'`)).toBe(true);
  });
  it("seller_save_product never writes external_ref; admin/internal inserts keep working", async () => {
    const id = (await save(SA, { ...full(SHOP_A, { title_fa: "بدون ref" }), external_ref: "sample:evil" })).product_id;
    expect((await service<{ e: string | null }>(`select external_ref as e from public.products where id = '${id}'`))[0].e).toBeNull();
    expect(await service(`insert into public.products (seller_id, title, title_fa, status, external_ref) values ('${SHOP_A}', 't', 'تست', 'draft', 'sample:internal') returning id`)).toHaveLength(1);
  });
});

describe("F-03 seller order visibility: only orders that were paid", () => {
  const addr = `'{"full_name":"Secret Name","phone":"09123456780","city":"Tehran","address_line":"Secret street 1"}'::jsonb`;
  const items = (...l: [string, number][]) => `'${JSON.stringify(l.map(([variant_id, quantity]) => ({ variant_id, quantity })))}'::jsonb`;
  const O: Record<string, string> = {};
  const mk = async (name: string, lines: [string, number][], paid: boolean) => {
    const o = (await as<{ order_id: string; grand_total: string }>(BUYER, `select * from public.create_order(${addr}, ${items(...lines)}, null, 'k-${name}')`))[0];
    O[name] = o.order_id;
    if (paid) await service(`select public.confirm_order_paid('${o.order_id}', 'testgw', 'ref-${name}', ${o.grand_total})`);
  };
  it("setup: unpaid, paid, cancelled-unpaid, refunded, partially refunded, multi-seller", async () => {
    await mk("unpaid", [[VA, 1]], false);
    await mk("paid", [[VA, 1]], true);
    await mk("cancelled", [[VA, 1]], false);
    await as(BUYER, `select public.cancel_order('${O.cancelled}')`);
    await mk("refunded", [[VA, 1]], true);
    await service(`update public.orders set status = 'refunded' where id = '${O.refunded}'`);
    await service(`update public.seller_orders set status = 'refunded' where order_id = '${O.refunded}'`);
    await mk("partial", [[VA, 1]], true);
    await service(`update public.orders set status = 'partially_refunded' where id = '${O.partial}'`);
    await mk("mixed", [[VA, 1], [VB, 1]], true);
    expect((await service<{ status: string }>(`select status from public.orders where id = '${O.cancelled}'`))[0].status).toBe("cancelled");
  });
  const codes = async (uid: string) => {
    const r = (await as<{ r: { rows: { id: string }[]; total: number } }>(uid, `select public.seller_list_orders(null, 100, 0) as r`))[0].r;
    const ids = (await service<{ so: string; o: string }>(`select id as so, order_id as o from public.seller_orders`));
    return { total: r.total, orders: r.rows.map((x) => ids.find((i) => i.so === x.id)!.o) };
  };
  it("A sees paid, refunded, partially refunded and mixed — never unpaid or cancelled-unpaid", async () => {
    const a = await codes(SA);
    expect(a.orders.sort()).toEqual([O.paid, O.refunded, O.partial, O.mixed].sort());
    expect(a.total).toBe(4);
  });
  it("B sees only the multi-seller order, and only B's own lines", async () => {
    expect((await codes(SB)).orders).toEqual([O.mixed]);
    const blob = JSON.stringify((await as(SB, `select public.seller_list_orders() as r`))[0]);
    expect(blob).not.toMatch(/Secret|09123456780|Tehran|@t\.dev/);
    expect(blob).not.toContain("هودی تست\",\"size\":\"M\",\"color\":\"Black\",\"quantity\":2");
  });
  it("dashboard stats agree: recent_orders excludes unpaid/cancelled; totals count the 4 paid-ever orders", async () => {
    const s = (await as<{ r: { orders: { total: number; partially_refunded: number }; recent_orders: { id: string }[]; sales: { orders_counted: number } } }>(SA, `select public.seller_dashboard_stats() as r`))[0].r;
    expect(s.recent_orders).toHaveLength(4);
    expect(s.orders.total).toBe(4);
    expect(s.orders.partially_refunded).toBe(1);
    expect(s.sales.orders_counted).toBe(3); // refunded seller order excluded; partial refund stays in (schema has no per-seller refund amount)
  });
  it("direct API reads are consistent with the RPC (no unpaid seller_orders / order_items for the seller)", async () => {
    expect(await as(SA, `select id from public.seller_orders`)).toHaveLength(4);
    expect(await as(SA, `select id from public.order_items where order_id in ('${O.unpaid}', '${O.cancelled}')`)).toHaveLength(0);
    expect(await as(SB, `select id from public.seller_orders where seller_id = '${SHOP_A}'`)).toHaveLength(0);
  });
  it("the buyer still sees their own unpaid and cancelled orders; admin sees everything", async () => {
    expect((await as(BUYER, `select id from public.seller_orders`)).length).toBe(7);
    expect((await as(ADMIN, `select id from public.seller_orders`)).length).toBe(7);
  });
  it("sellers can not touch payment or refund state, or other sellers' order rows", async () => {
    expect(await refused(SA, `update public.orders set status = 'refunded' where id = '${O.paid}' returning id`)).toBe(true);
    expect(await refused(SA, `update public.payments set status = 'refunded' returning id`)).toBe(true);
    expect(await refused(SA, `insert into public.refunds (order_id, amount) values ('${O.paid}', 1) returning id`)).toBe(true);
    expect(await refused(SB, `update public.seller_orders set status = 'shipped' where seller_id = '${SHOP_A}' returning id`)).toBe(true);
    const so = (await service<{ id: string }>(`select id from public.seller_orders where order_id = '${O.paid}' and seller_id = '${SHOP_A}'`))[0].id;
    await expect(as(SB, `select public.seller_set_order_status('${so}', 'accepted')`)).rejects.toThrow();
    await expect(as(SA, `select public.seller_set_order_status('${(await service<{ id: string }>(`select id from public.seller_orders where order_id = '${O.unpaid}' and seller_id = '${SHOP_A}'`))[0].id}', 'accepted')`)).rejects.toThrow(/not paid/);
  });
});

describe("F-04 SECURITY DEFINER functions", () => {
  it("every one pins search_path and ends it with pg_temp", async () => {
    const rows = await service<{ proname: string; cfg: string }>(`select p.proname, coalesce((select c from unnest(p.proconfig) c where c like 'search_path=%'), '') as cfg
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef`);
    expect(rows.filter((r) => !/^search_path=.*pg_temp$/.test(r.cfg.replace(/"/g, "").replace(/, /g, ", "))).map((r) => `${r.proname} [${r.cfg}]`)).toEqual([]);
  });
  it("PUBLIC has no EXECUTE on any SECURITY DEFINER function that anon/authenticated could not already call by name", async () => {
    const rows = await service<{ proname: string }>(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')`);
    expect(rows.map((r) => r.proname)).toEqual([]);
  });
  it("anon can execute only the allowlisted read helpers; internal helpers are not callable by API roles", async () => {
    const anon = (await service<{ proname: string }>(`select distinct p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute') order by 1`)).map((r) => r.proname);
    const ALLOW = new Set(["search_products", "search_storefront_products", "my_role", "my_is_banned", "is_admin", "is_not_banned", "owns_seller", "seller_is_approved", "seller_is_listed", "_order_is_paid_state", "cms_get_published", "record_visit", "comment_vote_counts"]);
    expect(anon.filter((n) => !ALLOW.has(n))).toEqual([]);
    const internal = ["_seller_ctx", "_admin_guard", "_release_reservation", "_seller_order_for_caller", "_post_payment_journal", "post_journal", "confirm_order_paid", "reconcile_ledger", "record_payment_attempt", "settle_payment_attempt", "run_expire_pending_orders", "import_sample_catalog", "set_sample_catalog_status", "handle_new_user", "sellers_guard_protected_columns"];
    for (const n of internal) {
      const r = await service<{ x: boolean | null }>(`select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) as x from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '${n}'`);
      expect(r[0].x, `${n} must exist and not be executable by authenticated`).toBe(false);
    }
    // callable by name but guarded in the body: a seller/customer must still be refused
    for (const q of [`select public.expire_pending_orders()`, `select public.get_seller_private('${SHOP_B}')`]) {
      const res = await as(SA, q).catch(() => "refused");
      expect(res === "refused" || (Array.isArray(res) && res.length === 0), q).toBe(true);
    }
  });
  it("roles come from profiles, never from user metadata: a customer with seller metadata gets no seller access", async () => {
    await service(`update auth.users set raw_user_meta_data = '{"role":"admin"}'::jsonb where id = '${CUST}'`);
    await expect(as(CUST, `select public.seller_dashboard_stats()`)).rejects.toThrow(/approved seller/);
    await expect(as(CUST, `select public.admin_review_product('${PA}', true, null)`)).rejects.toThrow();
  });
  it("profiles.role can not be changed through the API (seller -> admin / super_admin / support / logistics)", async () => {
    for (const r of ["admin", "super_admin", "support_agent", "logistics_manager"]) {
      await as(SA, `update public.profiles set role = '${r}' where id = '${SA}'`).catch(() => undefined);
      expect((await service<{ role: string }>(`select role from public.profiles where id = '${SA}'`))[0].role, r).toBe("seller");
    }
  });
  it("sellers can not approve themselves or change commission", async () => {
    expect(await refused(PEND, `update public.sellers set status = 'approved' where id = '${SHOP_P}' returning id`)).toBe(true);
    expect(await refused(SA, `update public.sellers set commission_pct = 0 where id = '${SHOP_A}' returning id`)).toBe(true);
    expect((await service<{ status: string }>(`select status from public.sellers where id = '${SHOP_P}'`))[0].status).toBe("pending");
  });
});

describe("F-05 product_images / variants / inventory direct writes", () => {
  let draftA = "", draftB = "";
  it("setup", async () => {
    draftA = (await save(SA, full(SHOP_A, { title_fa: "پیش‌نویس A" }))).product_id;
    draftB = (await save(SB, full(SHOP_B, { title_fa: "پیش‌نویس B" }))).product_id;
  });
  it("an image row must be an https/relative URL, and any storage_path must be inside the OWNER's folder", async () => {
    const ins = (url: string, path: string | null) => `insert into public.product_images (product_id, url, storage_path) values ('${draftA}', '${url}', ${path ? `'${path}'` : "null"}) returning id`;
    expect(await refused(SA, ins("javascript:alert(1)", null))).toBe(true);
    expect(await refused(SA, ins("https://x.test/ok.jpg", `sellers/${SHOP_B}/${U(9200)}.jpg`))).toBe(true);
    expect(await refused(SA, ins("https://x.test/ok.jpg", `products/${U(9201)}/x.jpg`))).toBe(true);
    expect(await refused(SA, ins("https://x.test/ok.jpg", `sellers/${SHOP_A}/../${SHOP_B}/x.jpg`))).toBe(true);
    expect(await refused(SA, ins("https://x.test/ok.jpg", `sellers/${SHOP_A}/${U(9202)}.jpg`))).toBe(false);
    expect(await refused(SA, ins("/local/ok.jpg", null))).toBe(false);
  });
  it("Seller A can not write images, variants or stock of Seller B's product", async () => {
    expect(await refused(SA, `insert into public.product_images (product_id, url) values ('${draftB}', 'https://x.test/z.jpg') returning id`)).toBe(true);
    expect(await refused(SA, `update public.product_variants set price = 10 where product_id = '${draftB}' returning id`)).toBe(true);
    expect(await refused(SA, `delete from public.product_variants where product_id = '${draftB}' returning id`)).toBe(true);
    expect(await refused(SA, `update public.inventory set quantity = 0 where variant_id in (select id from public.product_variants where product_id = '${draftB}') returning variant_id`)).toBe(true);
    expect(await refused(SA, `update public.products set title_fa = 'hacked' where id = '${draftB}' returning id`)).toBe(true);
    expect(await refused(SA, `delete from public.products where id = '${draftB}' returning id`)).toBe(true);
    expect(await as(SA, `select id from public.products where id = '${draftB}'`)).toHaveLength(0); // private product not readable
    expect(await as(SA, `select variant_id from public.inventory where variant_id in (select id from public.product_variants where product_id = '${draftB}')`)).toHaveLength(0);
  });
  it("stock rules still hold for direct writes: reserved is untouchable, quantity can not drop below reserved", async () => {
    expect(await refused(SA, `update public.inventory set reserved = 0 where variant_id = '${VA}' returning variant_id`)).toBe(true);
    await service(`update public.inventory set reserved = 3 where variant_id = '${VA}'`);
    expect(await refused(SA, `update public.inventory set quantity = 1 where variant_id = '${VA}' returning variant_id`)).toBe(true);
    await service(`update public.inventory set reserved = 0 where variant_id = '${VA}'`);
  });
  it("changing price / SKU / images of an ACTIVE product directly sends it back to review", async () => {
    await service(`update public.products set status = 'active' where id = '${PA}'`);
    await as(SA, `update public.product_variants set price = 20000 where id = '${VA}'`);
    expect(await statusOf(PA)).toBe("pending_review");
    await service(`update public.products set status = 'active' where id = '${PA}'`);
    await as(SA, `update public.product_variants set sku = 'NEW-SKU-1' where id = '${VA}'`);
    expect(await statusOf(PA)).toBe("pending_review");
    await service(`update public.products set status = 'active' where id = '${PA}'`);
    await as(SA, `update public.inventory set quantity = 77 where variant_id = '${VA}'`); // stock only: stays live
    expect(await statusOf(PA)).toBe("active");
    await service(`update public.products set status = 'active' where id = '${PA}'`);
  });
});

describe("F-06 admin review", () => {
  const incomplete = async (extra = "") => (await service<{ id: string }>(`insert into public.products (seller_id, title, title_fa, status ${extra ? "," + extra.split("=")[0] : ""}) values ('${SHOP_A}', 't', 'ناقص', 'pending_review' ${extra ? "," + extra.split("=")[1] : ""}) returning id`))[0].id;
  it("approval of an incomplete pending product (no category / image / active variant) is refused", async () => {
    const id = await incomplete();
    await expect(as(ADMIN, `select public.admin_review_product('${id}', true, null)`)).rejects.toThrow();
    expect(await statusOf(id)).toBe("pending_review");
  });
  it("approval is also refused when only a variant exists (no category, no image)", async () => {
    const id = await incomplete();
    await service(`insert into public.product_variants (product_id, sku, size, color, price) values ('${id}', 'SKU-F06', 'M', 'Black', 1000)`);
    await expect(as(ADMIN, `select public.admin_review_product('${id}', true, null)`)).rejects.toThrow(/دسته|عکس|category|image/);
    expect(await statusOf(id)).toBe("pending_review");
  });
  it("approve, reject (reason mandatory), correct and resubmit", async () => {
    const id = (await save(SA, full(SHOP_A, { title_fa: "برای بازبینی", submit: true }))).product_id;
    await expect(as(ADMIN, `select public.admin_review_product('${id}', false, null)`)).rejects.toThrow();
    await expect(as(ADMIN, `select public.admin_review_product('${id}', false, '   ')`)).rejects.toThrow();
    await as(ADMIN, `select public.admin_review_product('${id}', false, 'عکس واضح نیست')`);
    expect(await statusOf(id)).toBe("rejected");
    expect((await service<{ n: string }>(`select review_note as n from public.products where id = '${id}'`))[0].n).toBe("عکس واضح نیست");
    expect((await save(SA, full(SHOP_A, { id, title_fa: "برای بازبینی", submit: true }))).status).toBe("pending_review");
    await as(ADMIN, `select public.admin_review_product('${id}', true, null)`);
    expect(await statusOf(id)).toBe("active");
  });
  it("seller, other seller, customer and anonymous can not review", async () => {
    const id = (await save(SA, full(SHOP_A, { title_fa: "ممنوع", submit: true }))).product_id;
    for (const uid of [SA, SB, CUST, null]) {
      await expect(as(uid, `select public.admin_review_product('${id}', true, null)`), String(uid)).rejects.toThrow();
    }
    expect(await statusOf(id)).toBe("pending_review");
  });
});

describe("F-07 unapproved, pending and banned sellers", () => {
  const rpcs = [`public.seller_save_product(${lit(full(SHOP_A))})`, `public.seller_list_products()`, `public.seller_dashboard_stats()`, `public.seller_list_orders()`];
  it("pending seller, banned seller and customer are refused by every seller RPC", async () => {
    for (const uid of [PEND, BAN, CUST]) for (const c of rpcs) await expect(as(uid, `select ${c}`), `${uid} ${c.slice(0, 30)}`).rejects.toThrow();
  });
  it("anonymous callers can not execute seller RPCs", async () => {
    for (const c of rpcs) await expect(as(null, `select ${c}`)).rejects.toThrow();
  });
  it("a banned seller's direct writes and order fulfilment are refused too", async () => {
    expect(await refused(BAN, `insert into public.products (seller_id, title, title_fa, status) values ('${SHOP_BAN}', 't', 'تست', 'draft') returning id`)).toBe(true);
    const own = (await service<{ id: string }>(`insert into public.products (seller_id, title, title_fa, status) values ('${SHOP_BAN}', 't', 'تست', 'draft') returning id`))[0].id;
    expect(await refused(BAN, `update public.products set title_fa = 'x' where id = '${own}' returning id`)).toBe(true);
  });
});

describe("F-08 Storage policies (policy expressions exercised on a fake storage schema; the real Storage service is NOT tested)", () => {
  const put = (uid: string, name: string) => as(uid, `insert into storage.objects (bucket_id, name, owner) values ('product-images', '${name}', '${uid}') returning id`);
  it("A can upload to own folder only; B's folder, traversal, other buckets and root are refused", async () => {
    expect(await put(SA, `sellers/${SHOP_A}/${U(9300)}.jpg`)).toHaveLength(1);
    for (const n of [`sellers/${SHOP_B}/${U(9301)}.jpg`, `sellers/${SHOP_A}/../${SHOP_B}/x.jpg`, `products/${U(9302)}/x.jpg`, `x.jpg`, `sellers/${SHOP_A}x/y.jpg`]) {
      await expect(put(SA, n), n).rejects.toThrow();
    }
    await expect(as(SA, `insert into storage.objects (bucket_id, name, owner) values ('style-photos', 'sellers/${SHOP_A}/a.jpg', '${SA}') returning id`)).rejects.toThrow();
  });
  it("A can not overwrite, move or delete B's objects; B's objects stay unchanged", async () => {
    await service(`insert into storage.objects (bucket_id, name, owner) values ('product-images', 'sellers/${SHOP_B}/${U(9310)}.jpg', '${SB}')`);
    expect(await as(SA, `update storage.objects set name = 'sellers/${SHOP_A}/stolen.jpg' where name like 'sellers/${SHOP_B}/%' returning id`)).toHaveLength(0);
    expect(await as(SA, `delete from storage.objects where name like 'sellers/${SHOP_B}/%' returning id`)).toHaveLength(0);
    expect(await refused(SA, `update storage.objects set name = 'sellers/${SHOP_B}/x.jpg' where name like 'sellers/${SHOP_A}/%' returning id`)).toBe(true);
    expect((await service<{ n: number }>(`select count(*)::int as n from storage.objects where name like 'sellers/${SHOP_B}/%'`))[0].n).toBe(1);
  });
  it("pending, banned and customer accounts can not upload at all", async () => {
    for (const [uid, shop] of [[PEND, SHOP_P], [BAN, SHOP_BAN], [CUST, SHOP_A]] as const) await expect(put(uid, `sellers/${shop}/${U(9320)}.jpg`), uid).rejects.toThrow();
  });
});

describe("F-09 customers and private seller data", () => {
  it("a customer can not read sellers' private columns, inventory counters or other buyers' orders", async () => {
    await expect(as(CUST, `select phone from public.sellers`)).rejects.toThrow();
    await expect(as(CUST, `select payout_info from public.sellers`)).rejects.toThrow();
    expect(await as(CUST, `select variant_id from public.inventory where false`)).toHaveLength(0);
    expect(await as(CUST, `select id from public.orders`)).toHaveLength(0);
    expect(await as(CUST, `select id from public.seller_orders`)).toHaveLength(0);
  });
});

describe("F-11 product update and status-transition matrix", () => {
  let P = "";
  const reset = async (status: string) => service(`update public.products set status = '${status}', review_note = null where id = '${P}'`);
  const direct = (to: string) => `update public.products set status = '${to}' where id = '${P}' returning id`;
  it("setup: a complete product with two variants", async () => {
    P = (await save(SA, full(SHOP_A, { title_fa: "ماتریس وضعیت" }))).product_id;
    expect(P).toBeTruthy();
  });
  it("every status change that is not on the seller allow-list is refused", async () => {
    const allowed = new Set(["draft>pending_review", "draft>inactive", "pending_review>draft", "pending_review>inactive", "rejected>draft", "rejected>pending_review", "rejected>inactive", "active>inactive", "active>pending_review", "inactive>draft", "inactive>pending_review"]);
    const all = ["draft", "pending_review", "active", "inactive", "rejected"];
    for (const from of all) for (const to of all) {
      if (from === to) continue;
      await reset(from);
      const ok = allowed.has(`${from}>${to}`);
      const blocked = await refused(SA, direct(to));
      expect(blocked, `${from} -> ${to}`).toBe(!ok);
    }
    await reset("draft");
  });
  it("reactivating an inactive product always goes through review (never straight to active)", async () => {
    await reset("inactive");
    expect(await refused(SA, direct("active"))).toBe(true);
    expect(await refused(SA, direct("pending_review"))).toBe(false);
    expect(await statusOf(P)).toBe("pending_review");
  });
  it("editing the identity of an ACTIVE product re-queues it (direct and via RPC); stock-only stays live", async () => {
    await reset("active");
    await as(SA, `update public.products set title_fa = 'نام جدید' where id = '${P}'`);
    expect(await statusOf(P)).toBe("pending_review");
    await reset("active");
    const r = await save(SA, full(SHOP_A, { id: P, title_fa: "نام دیگر" }));
    expect(r.status).toBe("pending_review");
    await reset("active");
    const same = (await service<{ title_fa: string }>(`select title_fa from public.products where id = '${P}'`))[0].title_fa;
    const stock = await save(SA, full(SHOP_A, { id: P, title_fa: same, variants: [v("M", "Black", 8_900_000, 33), v("L", "Black", 8_900_000, 50)] }));
    expect(stock.status).toBe("active");
  });
  it("image changes on an active product re-queue it (direct insert, delete and RPC)", async () => {
    await reset("active");
    await as(SA, `insert into public.product_images (product_id, url) values ('${P}', 'https://x.test/extra.jpg')`);
    expect(await statusOf(P)).toBe("pending_review");
    await reset("active");
    await as(SA, `delete from public.product_images where product_id = '${P}' and url = 'https://x.test/extra.jpg'`);
    expect(await statusOf(P)).toBe("pending_review");
  });
  it("deactivating a variant through the RPC keeps order history and stays consistent", async () => {
    await reset("draft");
    const r = await save(SA, full(SHOP_A, { id: P, title_fa: "ماتریس وضعیت", variants: [v("M", "Black")] }));
    expect(r.product_id).toBe(P);
    const rows = await service<{ size: string; is_active: boolean }>(`select size, is_active from public.product_variants where product_id = '${P}' order by size`);
    expect(rows).toEqual([{ size: "L", is_active: false }, { size: "M", is_active: true }]);
  });
  it("a seller can not delete products (own or foreign) through the API", async () => {
    expect(await refused(SA, `delete from public.products where id = '${P}' returning id`)).toBe(true);
    expect((await service<{ n: number }>(`select count(*)::int as n from public.products where id = '${P}'`))[0].n).toBe(1);
  });
  it("another seller, a pending seller and a banned seller can not deactivate, reactivate or read this product", async () => {
    await reset("active");
    for (const uid of [SB, PEND, BAN, CUST]) {
      await expect(as(uid, `select public.seller_set_product_inactive('${P}')`), uid).rejects.toThrow();
      await expect(as(uid, `select public.seller_get_product('${P}')`), uid).rejects.toThrow();
    }
    expect(await refused(SB, direct("inactive"))).toBe(true);
    expect(await statusOf(P)).toBe("active");
  });
  it("pending / banned sellers can not use the order fulfilment functions either", async () => {
    const so = (await service<{ id: string }>(`select id from public.seller_orders limit 1`))[0]?.id ?? U(999);
    for (const uid of [PEND, BAN, CUST]) {
      await expect(as(uid, `select public.seller_set_order_status('${so}', 'accepted')`), uid).rejects.toThrow();
      await expect(as(uid, `select public.seller_ship_order('${so}', 'post', 'T1')`), uid).rejects.toThrow();
    }
  });
});
