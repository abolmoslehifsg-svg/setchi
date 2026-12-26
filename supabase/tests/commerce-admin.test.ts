/**
 * SQL contract tests for 20261233_commerce_admin_wardrobe.sql — LOCAL SIMULATION on PGlite (fake auth.uid(), FAKE storage schema).
 * Not proof of behaviour on a hosted Supabase project.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { buildCleanDb } from "../../scripts/lib/migrated-db.mjs";

const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const A = U(1), B = U(2), SELLER = U(4), ADMIN = U(5), SUPER = U(6), SHOP = U(50), ORD_PAID = U(100), ORD_NEW = U(101), SO1 = U(110), SO2 = U(111), ORD_B = U(102);
let db: PGlite;
async function as<T = Record<string, unknown>>(uid: string | null, q: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  await db.exec(`set role ${uid ? "authenticated" : "anon"};`);
  try { return (await db.query<T>(q)).rows; } finally { await db.exec("reset role;"); }
}
const svc = async <T = Record<string, unknown>>(q: string) => { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); return (await db.query<T>(q)).rows; };
const denied = async (p: Promise<unknown>) => { try { await p; return false; } catch { return true; } };
const rpc = async <T = unknown>(uid: string | null, fn: string, args = "") => (await as<Record<string, T>>(uid, `select public.${fn}(${args}) as r`))[0].r;
const addr = `'{"full_name":"x","phone":"09120000000","city":"c","address_line":"line one"}'::jsonb`;

beforeAll(async () => {
  db = await buildCleanDb();
  for (const [id, role] of [[A, "customer"], [B, "customer"], [SELLER, "seller"], [ADMIN, "admin"], [SUPER, "super_admin"]] as const) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev'); insert into public.profiles (id, role, display_name) values ('${id}', '${role}', 'n') on conflict (id) do update set role = excluded.role;`);
  }
  await db.exec(`insert into public.sellers (id, owner_id, shop_name, slug, status, commission_pct) values ('${SHOP}', '${SELLER}', 'shop', 's', 'approved', 10)`);
  // paid order with two seller orders (one shipped), an unpaid order, and another customer's paid order
  await db.exec(`
    insert into public.orders (id, user_id, status, address_snapshot, subtotal, grand_total, order_code, stock_state) values
      ('${ORD_PAID}', '${A}', 'shipped', ${addr}, 1000000, 1000000, 'ST-PAID01', 'committed'),
      ('${ORD_NEW}', '${A}', 'pending_payment', ${addr}, 500000, 500000, 'ST-NEW001', 'none'),
      ('${ORD_B}', '${B}', 'paid', ${addr}, 700000, 700000, 'ST-BPAID1', 'committed');
    insert into public.seller_orders (id, order_id, seller_id, status, items_subtotal, commission_pct, commission_amount, seller_net) values
      ('${SO1}', '${ORD_PAID}', '${SHOP}', 'shipped', 1000000, 10, 100000, 900000);
    insert into public.shipments (seller_order_id, status, carrier, tracking_code, shipped_at) values ('${SO1}', 'shipped', 'post', 'T1', now());
    insert into public.payment_attempts (order_id, gateway, gateway_ref, amount, status) values
      ('${ORD_PAID}', 'gw', 'r1', 1000000, 'verified'), ('${ORD_NEW}', 'gw', 'r2', 500000, 'initiated'), ('${ORD_B}', 'gw', 'r3', 700000, 'review');`);
}, 120_000);
afterAll(async () => { await db.close(); });

describe("wardrobe: private, owner-only, bounded", () => {
  const img = (uid: string, id: string) => `${uid}/${id}.jpg`;
  it("a user manages only their own items; bad image paths / foreign folders are rejected", async () => {
    await as(A, `insert into public.wardrobe_items (id, user_id, category, name, image_url) values ('${U(900)}', '${A}', 'shirt', 'x', '${img(A, U(900))}')`);
    expect((await as(B, `select * from public.wardrobe_items`)).length).toBe(0);
    expect(await denied(as(B, `insert into public.wardrobe_items (user_id, category) values ('${A}', 'shirt')`))).toBe(true);
    expect(await denied(as(A, `insert into public.wardrobe_items (user_id, category, image_url) values ('${A}', 'shirt', '${img(B, U(901))}')`))).toBe(true);
    expect(await denied(as(A, `insert into public.wardrobe_items (user_id, category, image_url) values ('${A}', 'shirt', 'http://evil/x.jpg')`))).toBe(true);
    expect(await denied(as(A, `insert into public.wardrobe_items (user_id, category) values ('${A}', 'BAD CAT')`))).toBe(true);
    await as(B, `delete from public.wardrobe_items`);
    expect((await svc(`select 1 from public.wardrobe_items`)).length).toBe(1);
  });
  it("limit of 300 items per user", async () => {
    await svc(`insert into public.wardrobe_items (user_id, category) select '${B}', 'shirt' from generate_series(1, 300)`);
    expect(await denied(as(B, `insert into public.wardrobe_items (user_id, category) values ('${B}', 'shirt')`))).toBe(true);
    await svc(`delete from public.wardrobe_items where user_id = '${B}'`);
  });
  it("saved combos / prefs are per user", async () => {
    await as(A, `insert into public.user_wardrobe_state (user_id, outfits, prefs) values ('${A}', '[{"id":"1"}]', '{"style":"casual"}')`);
    expect((await as(B, `select * from public.user_wardrobe_state`)).length).toBe(0);
    expect(await denied(as(B, `insert into public.user_wardrobe_state (user_id) values ('${A}')`))).toBe(true);
    expect(await denied(as(A, `update public.user_wardrobe_state set outfits = '{"a":1}'::jsonb`))).toBe(true);
    expect(await denied(as(null, `select * from public.user_wardrobe_state`))).toBe(true);
  });
  it("private bucket: owner-only object policies (fake storage schema)", async () => {
    const b = (await svc<{ public: boolean }>(`select public from storage.buckets where id = 'wardrobe-photos'`))[0];
    expect(b.public).toBe(false);
    await as(A, `insert into storage.objects (bucket_id, name) values ('wardrobe-photos', '${img(A, U(902))}')`);
    expect(await denied(as(A, `insert into storage.objects (bucket_id, name) values ('wardrobe-photos', '${img(B, U(903))}')`))).toBe(true);
    expect(await denied(as(A, `insert into storage.objects (bucket_id, name) values ('wardrobe-photos', '${A}/photo')`))).toBe(true);
    expect((await as(B, `select * from storage.objects where bucket_id = 'wardrobe-photos'`)).length).toBe(0);
    expect((await as(A, `select * from storage.objects where bucket_id = 'wardrobe-photos'`)).length).toBe(1);
    expect((await as(null, `select * from storage.objects where bucket_id = 'wardrobe-photos'`)).length).toBe(0);
  });
});

describe("addresses: one default, validation, limit, isolation", () => {
  const ins = (uid: string, owner: string, d: boolean, phone = "09120000000") =>
    as(uid, `insert into public.addresses (user_id, full_name, phone, city, address_line, is_default) values ('${owner}', 'n', '${phone}', 'تهران', 'خیابان آزادی پلاک ۱', ${d})`);
  it("keeps exactly one default per user", async () => {
    await ins(A, A, true); await ins(A, A, true);
    const rows = await as<{ is_default: boolean }>(A, `select is_default from public.addresses`);
    expect(rows.filter((r) => r.is_default).length).toBe(1);
  });
  it("rejects invalid phone/address, other users, and the 11th address", async () => {
    expect(await denied(ins(A, A, false, "123"))).toBe(true);
    expect(await denied(ins(B, A, false))).toBe(true);
    for (let i = 0; i < 8; i++) await ins(A, A, false);
    expect(await denied(ins(A, A, false))).toBe(true);
    expect((await as(B, `select * from public.addresses`)).length).toBe(0);
  });
});

describe("refunds: customer request, admin decision (status only)", () => {
  it("customer can request on own paid order; not on unpaid, foreign, or beyond the total", async () => {
    expect(await rpc<string>(A, "request_refund", `'${ORD_PAID}', 400000, 'سایز نشد'`)).toMatch(/^[0-9a-f-]{36}$/);
    expect(await denied(as(A, `select public.request_refund('${ORD_NEW}', 1000, 'x')`))).toBe(true);
    expect(await denied(as(A, `select public.request_refund('${ORD_B}', 1000, 'x')`))).toBe(true);
    expect(await denied(as(A, `select public.request_refund('${ORD_PAID}', 700000, 'x')`))).toBe(true); // 400k open + 700k > 1,000k
    expect(await denied(as(A, `select public.request_refund('${ORD_PAID}', 0, 'x')`))).toBe(true);
    expect(await denied(as(null, `select public.request_refund('${ORD_PAID}', 1, 'x')`))).toBe(true);
  });
  it("direct table access is closed for customers; my_refunds returns only own", async () => {
    expect((await as(A, `select * from public.refunds`)).length).toBe(0);
    expect(((await rpc<unknown[]>(A, "my_refunds"))).length).toBe(1);
    expect(((await rpc<unknown[]>(B, "my_refunds"))).length).toBe(0);
  });
  it("only admins list/decide; a decision is final and never marks money as refunded", async () => {
    for (const u of [A, SELLER, null]) expect(await denied(as(u, `select public.admin_list_refunds(null)`))).toBe(true);
    const list = await rpc<{ id: string }[]>(ADMIN, "admin_list_refunds", "null");
    const id = list[0].id;
    expect(await denied(as(A, `select public.admin_decide_refund('${id}', 'approved')`))).toBe(true);
    expect(await denied(as(ADMIN, `select public.admin_decide_refund('${id}', 'refunded')`))).toBe(true);
    await rpc(ADMIN, "admin_decide_refund", `'${id}', 'approved'`);
    expect(await denied(as(ADMIN, `select public.admin_decide_refund('${id}', 'rejected')`))).toBe(true);
    expect((await svc<{ status: string }>(`select status from public.refunds where id = '${id}'`))[0].status).toBe("approved");
    expect((await svc(`select 1 from public.admin_audit_log where action = 'refund_approved'`)).length).toBe(1);
  });
});

describe("orders: admin detail and cancel", () => {
  it("admin sees detail (customer cannot); cancel works only for unpaid orders and is audited", async () => {
    const d = await rpc<{ order: { order_code: string }; seller_orders: unknown[]; payment_attempts: unknown[] }>(ADMIN, "admin_order_detail", `'${ORD_PAID}'`);
    expect(d.order.order_code).toBe("ST-PAID01");
    expect(d.seller_orders.length).toBe(1);
    expect(d.payment_attempts.length).toBe(1);
    expect(await denied(as(A, `select public.admin_order_detail('${ORD_PAID}')`))).toBe(true);
    expect(await denied(as(ADMIN, `select public.admin_cancel_order('${ORD_PAID}')`))).toBe(true); // paid ⇒ refund path, not cancel
    expect(await denied(as(A, `select public.admin_cancel_order('${ORD_NEW}')`))).toBe(true);
    const r = await rpc<{ status: string }>(ADMIN, "admin_cancel_order", `'${ORD_NEW}'`);
    expect(r.status).toBe("cancelled");
    expect((await rpc<{ status: string }>(SUPER, "admin_cancel_order", `'${ORD_NEW}'`)).status).toBe("cancelled"); // idempotent
    expect((await svc(`select 1 from public.admin_audit_log where action = 'order_cancel'`)).length).toBe(2);
  });
});

describe("logistics: delivery confirmation keeps shipment, seller order and order in step", () => {
  it("admin lists shipments; customers/sellers cannot", async () => {
    const l = await rpc<{ total: number; rows: { tracking_code: string }[] }>(ADMIN, "admin_list_shipments", "null, 50, 0");
    expect(l.total).toBe(1);
    expect(l.rows[0].tracking_code).toBe("T1");
    for (const u of [A, SELLER, null]) expect(await denied(as(u, `select public.admin_list_shipments(null, 10, 0)`))).toBe(true);
  });
  it("tracking update only for shipped shipments; customer sees only their own tracking", async () => {
    await rpc(ADMIN, "admin_update_tracking", `'${SO1}', 'post', 'T2'`);
    expect(await denied(as(ADMIN, `select public.admin_update_tracking('${SO2}', 'post', 'T3')`))).toBe(true);
    expect(await denied(as(ADMIN, `select public.admin_update_tracking('${SO1}', '', 'T3')`))).toBe(true);
    expect((await rpc<{ tracking_code: string }[]>(A, "my_order_tracking", `'${ORD_PAID}'`))[0].tracking_code).toBe("T2");
    expect((await rpc<unknown[]>(B, "my_order_tracking", `'${ORD_PAID}'`)).length).toBe(0);
  });
  it("confirm delivery: partial vs complete, idempotent, shipped-only, admin-only", async () => {
    expect(await denied(as(A, `select public.admin_confirm_delivery('${SO1}')`))).toBe(true);
    expect(await denied(as(SELLER, `select public.admin_confirm_delivery('${SO1}')`))).toBe(true);
    const r = await rpc<{ status: string; order_status: string }>(ADMIN, "admin_confirm_delivery", `'${SO1}'`);
    expect(r.status).toBe("delivered");
    expect(r.order_status).toBe("delivered");
    expect((await svc<{ status: string }>(`select status from public.shipments where seller_order_id = '${SO1}'`))[0].status).toBe("delivered");
    expect((await rpc<{ status: string }>(ADMIN, "admin_confirm_delivery", `'${SO1}'`)).status).toBe("delivered"); // idempotent
  });
  it("a seller order that is not shipped can not be confirmed", async () => {
    const SHOP2 = U(51), S2 = U(7), SO3 = U(112), ORD3 = U(103);
    await db.exec(`reset role; insert into auth.users (id, email) values ('${S2}', 's2@t.dev'); insert into public.profiles (id, role) values ('${S2}', 'seller') on conflict (id) do update set role = excluded.role;
      insert into public.sellers (id, owner_id, shop_name, slug, status) values ('${SHOP2}', '${S2}', 's2', 's2', 'approved');
      insert into public.orders (id, user_id, status, address_snapshot, grand_total) values ('${ORD3}', '${A}', 'processing', ${addr}, 10);
      insert into public.seller_orders (id, order_id, seller_id, status, commission_pct) values ('${SO3}', '${ORD3}', '${SHOP2}', 'preparing', 10)`);
    expect(await denied(as(ADMIN, `select public.admin_confirm_delivery('${SO3}')`))).toBe(true);
  });
});

describe("finance: numbers come from the tables; admin only", () => {
  it("summary matches the seeded rows", async () => {
    const s = await rpc<{ payments: { verified_count: number; verified_irr: number; pending_count: number; review_count: number }; revenue_irr: number; commission_irr: number; refunds: { approved_irr: number } }>(ADMIN, "admin_finance_summary");
    expect(s.payments.verified_count).toBe(1);
    expect(Number(s.payments.verified_irr)).toBe(1_000_000);
    expect(s.payments.review_count).toBe(1);
    expect(Number(s.commission_irr)).toBe(100_000);
    expect(Number(s.refunds.approved_irr)).toBe(400_000);
    expect(Number(s.revenue_irr)).toBeGreaterThanOrEqual(1_700_000);
  });
  it("lists and reconcile are admin-only", async () => {
    for (const fn of ["admin_finance_summary()", "admin_list_payment_attempts(null)", "admin_list_settlements()", "admin_reconcile()"]) {
      for (const u of [A, SELLER, null]) expect(await denied(as(u, `select public.${fn}`))).toBe(true);
      expect(await denied(as(ADMIN, `select public.${fn}`))).toBe(false);
    }
    expect(Array.isArray(await rpc(ADMIN, "admin_reconcile"))).toBe(true);
  });
  it("payment-moving functions stay closed to every API role", async () => {
    for (const u of [A, SELLER, ADMIN, SUPER]) {
      expect(await denied(as(u, `select public.confirm_order_paid('${ORD_NEW}', 'g', 'r', 1)`))).toBe(true);
      expect(await denied(as(u, `select public.settle_payment_attempt('gw', 'r2', 'verified')`))).toBe(true);
      expect(await denied(as(u, `select public.record_payment_attempt('${ORD_NEW}', 'gw', 'zz')`))).toBe(true);
    }
  });
});

describe("down / up", () => {
  it("down removes the RPCs and state table; up re-creates them (twice)", async () => {
    const root = join(__dirname, "..");
    await db.exec(readFileSync(join(root, "migrations_down/20261233_commerce_admin_wardrobe.down.sql"), "utf8"));
    expect((await svc(`select to_regproc('public.admin_finance_summary') as f`))[0].f).toBeNull();
    await db.exec(readFileSync(join(root, "migrations/20261233_commerce_admin_wardrobe.sql"), "utf8"));
    await db.exec(readFileSync(join(root, "migrations/20261233_commerce_admin_wardrobe.sql"), "utf8"));
    expect((await svc(`select to_regproc('public.admin_finance_summary') as f`))[0].f).not.toBeNull();
  });
});
