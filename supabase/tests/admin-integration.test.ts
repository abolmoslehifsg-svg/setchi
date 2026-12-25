/**
 * SQL contract tests for 20261231_admin_supabase_integration.sql — LOCAL SIMULATION on PGlite (fake auth.uid(), no PostgREST/JWT).
 * They prove the policy/function logic; they do NOT prove behaviour on a hosted Supabase project.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { buildCleanDb } from "../../scripts/lib/migrated-db.mjs";

const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const OWNER = U(1), ADMIN = U(2), CUSTOMER = U(3), CUSTOMER2 = U(4), SELLER_U = U(5), BANNED_ADMIN = U(6), SUPPORT = U(7);
const SHOP = U(50);
let db: PGlite;

async function as<T = Record<string, unknown>>(uid: string | null, q: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  await db.exec(`set role ${uid ? "authenticated" : "anon"};`);
  try { return (await db.query<T>(q)).rows; } finally { await db.exec("reset role;"); }
}
const svc = async <T = Record<string, unknown>>(q: string) => { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); return (await db.query<T>(q)).rows; };
const lit = (o: unknown) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const denied = async (p: Promise<unknown>) => { try { await p; return false; } catch { return true; } };
type Stats = { products: { total: number; active: number }; sellers: { approved: number; pending: number }; orders: { total: number; pending_payment: number; paid_count: number; revenue_irr: number | string };
  inventory_units: number | string; visits: { today: number; last24h: number; last7d: number; last30d: number }; recent_orders: unknown[]; top_products: { title: string; qty: number }[] };
const stats = (uid: string | null) => as<{ r: Stats }>(uid, `select public.admin_dashboard_stats() as r`).then((x) => x[0].r);

beforeAll(async () => {
  db = await buildCleanDb();
  for (const [id, role] of [[OWNER, "super_admin"], [ADMIN, "admin"], [CUSTOMER, "customer"], [CUSTOMER2, "customer"], [SELLER_U, "seller"], [BANNED_ADMIN, "admin"], [SUPPORT, "support_agent"]] as const) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev'); insert into public.profiles (id, role, display_name) values ('${id}', '${role}', 'n-${id.slice(-2)}') on conflict (id) do update set role = excluded.role;`);
  }
  await db.exec(`update public.profiles set is_banned = true where id = '${BANNED_ADMIN}'`);
  await db.exec(`insert into public.sellers (id, owner_id, shop_name, slug, status, commission_pct) values ('${SHOP}', '${SELLER_U}', 'shop', 'shop', 'pending', 10)`);
  await db.exec(`insert into public.products (id, seller_id, title, title_fa, status) values ('${U(60)}', '${SHOP}', 't', 'کت', 'active'), ('${U(61)}', '${SHOP}', 't2', 'شلوار', 'draft')`);
  await db.exec(`insert into public.product_variants (id, product_id, sku, size, color, price) values ('${U(70)}', '${U(60)}', 'S1', 'M', 'black', 1000000)`);
  await db.exec(`insert into public.inventory (variant_id, quantity, reserved) values ('${U(70)}', 10, 3)`);
  const addr = `'{"city":"x"}'::jsonb`;
  await db.exec(`insert into public.orders (id, user_id, status, address_snapshot, subtotal, grand_total, order_code) values
    ('${U(80)}', '${CUSTOMER}', 'paid', ${addr}, 2000000, 2000000, 'A1'), ('${U(81)}', '${CUSTOMER}', 'pending_payment', ${addr}, 500000, 500000, 'A2'), ('${U(82)}', '${CUSTOMER2}', 'cancelled', ${addr}, 700000, 700000, 'A3')`);
  await db.exec(`insert into public.seller_orders (id, order_id, seller_id, items_subtotal, commission_pct) values ('${U(90)}', '${U(80)}', '${SHOP}', 2000000, 10)`);
  await db.exec(`insert into public.order_items (order_id, seller_order_id, variant_id, product_title_fa, size, color, unit_price, quantity, line_total) values ('${U(80)}', '${U(90)}', '${U(70)}', 'کت', 'M', 'black', 1000000, 2, 2000000)`);
}, 120_000);
afterAll(async () => { await db.close(); });

describe("dashboard statistics come from the database and only for admins", () => {
  it("admin sees real aggregates (paid revenue excludes unpaid/cancelled orders; inventory = quantity - reserved of active variants)", async () => {
    const s = await stats(ADMIN);
    expect(s.products).toEqual({ total: 2, active: 1 });
    expect(s.sellers).toEqual({ approved: 0, pending: 1 });
    expect(s.orders.total).toBe(3);
    expect(s.orders.pending_payment).toBe(1);
    expect(s.orders.paid_count).toBe(1);
    expect(Number(s.orders.revenue_irr)).toBe(2000000);
    expect(Number(s.inventory_units)).toBe(7);
    expect(s.recent_orders.length).toBe(3);
    expect(s.top_products).toEqual([expect.objectContaining({ title: "کت", qty: 2 })]);
  });
  it("anon, customer, seller, support agent and a banned admin are refused", async () => {
    for (const who of [null, CUSTOMER, SELLER_U, SUPPORT, BANNED_ADMIN]) expect(await denied(stats(who)), String(who)).toBe(true);
  });
});

describe("visit counting (privacy-light, abuse-resistant)", () => {
  it("anonymous visitors can record; one row per visitor per day; invalid ids are ignored; nobody can read the table directly", async () => {
    await as(null, `select public.record_visit('abcdefghijklmnop1234')`);
    await as(null, `select public.record_visit('abcdefghijklmnop1234')`);
    await as(CUSTOMER, `select public.record_visit('zyxwvutsrqponmlk9876')`);
    await as(null, `select public.record_visit('short')`);
    await as(null, `select public.record_visit('<script>alert(1)</script>0000')`);
    await as(null, `select public.record_visit(null)`);
    const s = await stats(ADMIN);
    expect(s.visits).toEqual({ today: 2, last24h: 2, last7d: 2, last30d: 2 });
    for (const who of [null, CUSTOMER, ADMIN]) expect(await denied(as(who, `select * from public.site_visits`)), String(who)).toBe(true);
    expect(await denied(as(null, `insert into public.site_visits (visitor) values ('abcdefghijklmnop0000')`))).toBe(true);
  });
});

describe("seller approval", () => {
  it("admin lists and approves; status, commission and an audit row are persisted", async () => {
    const list = await as<{ r: { id: string; status: string; product_count: number }[] }>(ADMIN, `select public.admin_list_sellers('pending') as r`);
    expect(list[0].r).toEqual([expect.objectContaining({ id: SHOP, status: "pending", product_count: 2 })]);
    await as(ADMIN, `select public.admin_set_seller_status('${SHOP}', 'approved', 15)`);
    const row = await svc<{ status: string; commission_pct: string }>(`select status::text, commission_pct::text from public.sellers where id = '${SHOP}'`);
    expect(row[0]).toEqual({ status: "approved", commission_pct: "15.00" });
    expect(String((await svc<{ n: string }>(`select count(*) n from public.admin_audit_log where action = 'seller.status' and actor = '${ADMIN}'`))[0].n)).toBe("1");
    expect((await stats(ADMIN)).sellers).toEqual({ approved: 1, pending: 0 });
  });
  it("sellers, customers, anon and banned admins cannot approve; sellers cannot self-approve through the table either; bad input is rejected", async () => {
    for (const who of [null, CUSTOMER, SELLER_U, SUPPORT, BANNED_ADMIN]) {
      expect(await denied(as(who, `select public.admin_set_seller_status('${SHOP}', 'approved', 0)`)), String(who)).toBe(true);
      expect(await denied(as(who, `select public.admin_list_sellers()`)), String(who)).toBe(true);
    }
    expect(await denied(as(SELLER_U, `update public.sellers set status = 'approved', commission_pct = 0 where id = '${SHOP}'`))).toBe(true);
    expect(await denied(as(ADMIN, `select public.admin_set_seller_status('${SHOP}', 'god')`))).toBe(true);
    expect(await denied(as(ADMIN, `select public.admin_set_seller_status('${SHOP}', 'approved', 101)`))).toBe(true);
    expect(await denied(as(ADMIN, `select public.admin_set_seller_status('${U(999)}', 'approved')`))).toBe(true);
  });
});

describe("orders overview (read-only, admin only, no addresses)", () => {
  it("lists with filter/paging and exposes no address snapshot", async () => {
    const all = await as<{ r: { total: number; orders: Record<string, unknown>[] } }>(ADMIN, `select public.admin_list_orders(null, 2, 0) as r`);
    expect(all[0].r.total).toBe(3);
    expect(all[0].r.orders.length).toBe(2);
    expect(Object.keys(all[0].r.orders[0])).not.toContain("address_snapshot");
    const paid = await as<{ r: { total: number; orders: { order_code: string; item_count: number }[] } }>(ADMIN, `select public.admin_list_orders('paid') as r`);
    expect(paid[0].r.orders).toEqual([expect.objectContaining({ order_code: "A1", item_count: 1 })]);
  });
  it("refuses non-admins and invalid status; there is no admin write path for orders here", async () => {
    for (const who of [null, CUSTOMER, SELLER_U, BANNED_ADMIN]) expect(await denied(as(who, `select public.admin_list_orders()`)), String(who)).toBe(true);
    expect(await denied(as(ADMIN, `select public.admin_list_orders('bogus')`))).toBe(true);
    const changed = await as(ADMIN, `update public.orders set status = 'paid' where id = '${U(81)}' returning id`).catch(() => []);
    expect(changed.length).toBe(0); // no UPDATE policy: orders change only through the trusted commerce functions
    expect((await svc<{ s: string }>(`select status::text s from public.orders where id = '${U(81)}'`))[0].s).toBe("pending_payment");
  });
});

describe("team roles (owner only)", () => {
  it("any admin may list the team; customers/sellers may not", async () => {
    const t = await as<{ r: { id: string; role: string }[] }>(ADMIN, `select public.admin_list_team() as r`);
    expect(t[0].r.map((x) => x.role).sort()).toEqual(["admin", "admin", "super_admin", "support_agent"]);
    for (const who of [null, CUSTOMER, SELLER_U]) expect(await denied(as(who, `select public.admin_list_team()`))).toBe(true);
  });
  it("only the owner (super_admin) can assign roles; an admin cannot", async () => {
    expect(await denied(as(ADMIN, `select public.admin_set_user_role('${CUSTOMER}', 'admin')`))).toBe(true);
    await as(OWNER, `select public.admin_set_user_role('${CUSTOMER}', 'logistics_manager')`);
    expect((await svc<{ role: string }>(`select role::text from public.profiles where id = '${CUSTOMER}'`))[0].role).toBe("logistics_manager");
    expect(String((await svc<{ n: string }>(`select count(*) n from public.admin_audit_log where action = 'user.role' and actor = '${OWNER}'`))[0].n)).toBe("1");
    await as(OWNER, `select public.admin_set_user_role('${CUSTOMER}', 'customer')`);
  });
  it("cannot change own role, a super_admin, a seller, assign seller/super_admin, or a missing user", async () => {
    expect(await denied(as(OWNER, `select public.admin_set_user_role('${OWNER}', 'customer')`))).toBe(true);
    expect(await denied(as(OWNER, `select public.admin_set_user_role('${SELLER_U}', 'customer')`))).toBe(true);
    expect(await denied(as(OWNER, `select public.admin_set_user_role('${CUSTOMER}', 'seller')`))).toBe(true);
    expect(await denied(as(OWNER, `select public.admin_set_user_role('${CUSTOMER}', 'super_admin')`))).toBe(true);
    expect(await denied(as(OWNER, `select public.admin_set_user_role('${U(998)}', 'admin')`))).toBe(true);
  });
  it("a normal user cannot promote themselves through the table", async () => {
    expect(await denied(as(CUSTOMER2, `update public.profiles set role = 'admin' where id = '${CUSTOMER2}'`))).toBe(true);
  });
});

describe("outfits (public read, admin write)", () => {
  const outfit = (o: Record<string, unknown> = {}) => ({ id: "o-1", titleFa: "ست تست", image: "https://example.com/a.jpg", items: [], ...o });
  const upsert = (uid: string | null, o: Record<string, unknown>) => as(uid, `insert into public.site_outfits (id, data) values ('${o.id}', ${lit(o)}) on conflict (id) do update set data = excluded.data`);
  it("admin writes persist and everyone (anon included) reads them", async () => {
    await upsert(ADMIN, outfit());
    for (const who of [null, CUSTOMER]) expect((await as<{ id: string }>(who, `select id from public.site_outfits`)).map((r) => r.id)).toEqual(["o-1"]);
    await upsert(ADMIN, outfit({ titleFa: "ویرایش‌شده" }));
    expect((await as<{ t: string }>(null, `select data->>'titleFa' t from public.site_outfits`))[0].t).toBe("ویرایش‌شده");
    await as(ADMIN, `delete from public.site_outfits where id = 'o-1'`);
    expect((await as(null, `select 1 from public.site_outfits`)).length).toBe(0);
  });
  it("anon, customers, sellers, banned admins cannot write or delete", async () => {
    await upsert(ADMIN, outfit({ id: "o-2" }));
    for (const who of [null, CUSTOMER, SELLER_U, BANNED_ADMIN]) {
      expect(await denied(upsert(who, outfit({ id: "o-3", titleFa: "x" }))), String(who)).toBe(true);
      await as(who, `delete from public.site_outfits where id = 'o-2'`).catch(() => undefined);
    }
    expect((await svc(`select 1 from public.site_outfits where id = 'o-2'`)).length).toBe(1);
  });
  it("rejects javascript:/http images, id mismatch and a missing title (server-side)", async () => {
    for (const bad of [outfit({ id: "o-4", image: "javascript:alert(1)" }), outfit({ id: "o-4", image: "http://plain.example/a.jpg" }), outfit({ id: "o-4", titleFa: "" }), outfit({ id: "o-4", items: "x" })]) {
      expect(await denied(upsert(ADMIN, bad))).toBe(true);
    }
    expect(await denied(as(ADMIN, `insert into public.site_outfits (id, data) values ('o-5', ${lit(outfit({ id: "other" }))})`))).toBe(true);
    await upsert(ADMIN, outfit({ id: "o-6", image: "data:image/jpeg;base64,/9j/4AAQ" })); // admin-uploaded compressed photo is allowed
  });
});

describe("comments (real accounts, RLS)", () => {
  const post = (uid: string | null, body: string, extra = "") =>
    as<{ id: string }>(uid, `insert into public.style_comments (target_type, target_id, user_id, author_name, body ${extra ? ", parent_id" : ""}) values ('outfit', 'o1', '${uid}', 'نام', $b$${body}$b$ ${extra ? `, '${extra}'` : ""}) returning id`);
  let first = "";
  it("anyone reads; only a signed-in, non-banned user posts as themselves", async () => {
    first = (await post(CUSTOMER, "نظر اول"))[0].id;
    expect((await as(null, `select 1 from public.style_comments`)).length).toBe(1);
    expect(await denied(post(null, "anon"))).toBe(true);
    expect(await denied(as(CUSTOMER, `insert into public.style_comments (target_type, target_id, user_id, author_name, body) values ('outfit','o1','${CUSTOMER2}','x','impersonation')`))).toBe(true);
    expect(await denied(post(BANNED_ADMIN, "banned user"))).toBe(true);
    expect(await denied(post(CUSTOMER, "x"))).toBe(true);                  // too short
    expect(await denied(post(CUSTOMER, "a".repeat(1001)))).toBe(true);     // too long
    expect(await denied(post(CUSTOMER, "bidi \u202E trick"))).toBe(true);   // control/bidi characters
  });
  it("replies must stay on the same target; deleting a root removes its replies", async () => {
    const reply = (await post(CUSTOMER2, "پاسخ", first))[0].id;
    expect(reply).toBeTruthy();
    await svc(`insert into public.style_comments (id, target_type, target_id, user_id, author_name, body) values ('${U(300)}', 'outfit', 'other', '${CUSTOMER}', 'n', 'other target')`);
    expect(await denied(as(CUSTOMER, `insert into public.style_comments (target_type, target_id, user_id, author_name, body, parent_id) values ('outfit','o1','${CUSTOMER}','n','cross target reply','${U(300)}')`))).toBe(true);
  });
  it("only the author or an admin deletes", async () => {
    expect((await as(CUSTOMER2, `delete from public.style_comments where id = '${first}' returning id`)).length).toBe(0);
    expect((await as(null, `delete from public.style_comments where id = '${first}' returning id`).catch(() => [])).length).toBe(0);
    expect((await svc(`select 1 from public.style_comments where id = '${first}'`)).length).toBe(1);
    expect((await as(ADMIN, `delete from public.style_comments where id = '${first}' returning id`)).length).toBe(1);
    expect((await svc(`select 1 from public.style_comments where parent_id = '${first}'`)).length).toBe(0); // cascade
  });
  it("votes: own only, aggregated through comment_vote_counts, voters stay private", async () => {
    const c = (await post(CUSTOMER, "برای رأی"))[0].id;
    await as(CUSTOMER2, `insert into public.style_comment_votes (comment_id, user_id, vote) values ('${c}', '${CUSTOMER2}', 1)`);
    await as(SELLER_U, `insert into public.style_comment_votes (comment_id, user_id, vote) values ('${c}', '${SELLER_U}', -1)`);
    expect(await denied(as(CUSTOMER, `insert into public.style_comment_votes (comment_id, user_id, vote) values ('${c}', '${CUSTOMER2}', 1)`))).toBe(true);
    expect(await denied(as(CUSTOMER, `insert into public.style_comment_votes (comment_id, user_id, vote) values ('${c}', '${CUSTOMER}', 5)`))).toBe(true);
    const counts = await as<{ likes: number; dislikes: number }>(null, `select * from public.comment_vote_counts('outfit', 'o1') where comment_id = '${c}'`);
    expect(counts[0]).toMatchObject({ likes: 1, dislikes: 1 });
    expect((await as(CUSTOMER, `select 1 from public.style_comment_votes`)).length).toBe(0);
    expect((await as(null, `select 1 from public.style_comment_votes`).catch(() => [])).length).toBe(0);
  });
});

describe("migration hygiene", () => {
  it("is recorded, and its down script removes everything it created (and the migration can be re-applied twice)", async () => {
    const up = readFileSync(join(__dirname, "../migrations/20261231_admin_supabase_integration.sql"), "utf8");
    const down = readFileSync(join(__dirname, "../migrations_down/20261231_admin_supabase_integration.down.sql"), "utf8");
    expect((await svc(`select 1 from public.app_migrations where name = '20261231_admin_supabase_integration'`)).length).toBe(1);
    await db.exec(down);
    expect(Number((await svc<{ n: string }>(`select count(*) n from pg_class where relname in ('site_outfits','style_comments','style_comment_votes','site_visits','admin_audit_log')`))[0].n)).toBe(0);
    expect(Number((await svc<{ n: string }>(`select count(*) n from pg_proc where proname like 'admin\\_%' escape '\\' and proname in ('admin_dashboard_stats','admin_list_sellers','admin_set_seller_status','admin_list_orders','admin_list_team','admin_set_user_role')`))[0].n)).toBe(0);
    await db.exec(up);
    await db.exec(up);
  });
});
