/**
 * REAL multi-connection concurrency tests against a real PostgreSQL server (NOT Supabase, NOT PostgREST).
 * Every request runs in its own `psql` process = its own connection and transaction, so requests genuinely overlap.
 *
 * Skipped unless SETCHI_PG_PORT is set (a throwaway server you control; it creates and drops the database
 * `setchi_conc` and the cluster roles anon/authenticated if missing). Example:
 *   SETCHI_PG_HOST=/tmp SETCHI_PG_PORT=5544 SETCHI_PG_USER=postgres npx vitest run supabase/tests/concurrency.pg.test.ts
 * Never point it at a database you care about.
 */
import { execFile, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PORT = process.env.SETCHI_PG_PORT;
const HOST = process.env.SETCHI_PG_HOST ?? "localhost";
const USER = process.env.SETCHI_PG_USER ?? "postgres";
const DB = "setchi_conc";
const enabled = Boolean(PORT);

const file = (f: string) => readFileSync(resolve(__dirname, "..", f), "utf8");
const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ADMIN = U(1), BUYER = U(2), BUYER2 = U(3), SELLER_A = U(4), SELLER_B = U(5);
const SHOP_A = U(101), SHOP_B = U(102), PROD_A = U(201), PROD_B = U(202), V_A1 = U(301), V_B1 = U(303);

type Res = { code: number; out: string; err: string };
const base = (db: string) => ["-h", HOST, "-p", PORT!, "-U", USER, "-d", db, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"];
/** one psql process = one connection. Statements in one -c string run as ONE implicit transaction. */
function psql(sqlText: string, db = DB): Promise<Res> {
  return new Promise((done) => {
    execFile("psql", [...base(db), "-c", sqlText], { encoding: "utf8" }, (e, out, err) =>
      done({ code: e ? ((e as { code?: number }).code ?? 1) : 0, out: out.trim().split("\n").pop() ?? "", err: err.split("\n").filter((l) => !l.startsWith("NOTICE:")).join("\n").trim() }));
  });
}
const admin = (sqlText: string, db = DB) => execFileSync("psql", [...base(db), "-c", sqlText], { encoding: "utf8" }).trim();
const adminFile = (text: string, db = DB) => execFileSync("psql", [...base(db), "-f", "-"], { input: text, encoding: "utf8" });

const addr = `'{"full_name":"A","phone":"09123456780","city":"Tehran","address_line":"Azadi st 1"}'::jsonb`;
const items = (...l: [string, number][]) => `'${JSON.stringify(l.map(([variant_id, quantity]) => ({ variant_id, quantity })))}'::jsonb`;
/** an API call as role `authenticated` with the given user (what PostgREST does per request) */
const asUser = (uid: string, stmt: string) =>
  `set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false); ${stmt}`;
const create = (uid: string, its: string, key: string | null, address: string = addr) =>
  psql(asUser(uid, `select order_id, order_code, subtotal, shipping_total, grand_total from public.create_order(${address}, ${its}, null, ${key === null ? "null" : `'${key}'`});`));
const ordersOf = (uid: string) => admin(`select count(*) from public.orders where user_id = '${uid}'`);
const reserved = (v: string) => Number(admin(`select reserved from public.inventory where variant_id = '${v}'`));
/** Test-only cleanup (superuser): the ledger is immutable by design, so its triggers are switched off just for the wipe. */
const reset = (v: string, q: number) => admin(`
  alter table public.ledger_entries disable trigger ledger_no_update;
  alter table public.ledger_entries disable trigger ledger_no_truncate;
  truncate public.ledger_entries, public.payment_attempts, public.payments, public.order_items, public.seller_orders, public.orders cascade;
  alter table public.ledger_entries enable trigger ledger_no_update;
  alter table public.ledger_entries enable trigger ledger_no_truncate;
  update public.inventory set quantity = ${q}, reserved = 0 where variant_id = '${v}';`);
const id = (r: Res) => r.out.split("|")[0];

describe.skipIf(!enabled)("real PostgreSQL, parallel connections", () => {
  beforeAll(() => {
    admin(`drop database if exists ${DB}`, "postgres");
    admin(`create database ${DB}`, "postgres");
    adminFile(`
      do $$ begin
        if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
        if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
      end $$;
      create schema auth;
      create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
      create extension if not exists pgcrypto;`);
    adminFile(file("schema.sql"));
    adminFile(file("rls.sql"));
    adminFile(file("commerce.sql"));
    adminFile(`grant usage on schema public to anon, authenticated;
      grant select, insert, update, delete on all tables in schema public to anon, authenticated;
      grant execute on all functions in schema public to anon, authenticated;`);
    adminFile(file("rls.sql").slice(file("rls.sql").indexOf("revoke select on public.sellers")));
    adminFile(file("commerce.sql").slice(file("commerce.sql").indexOf("-- ---------- grants ----------")));
    adminFile(`revoke all on function public._release_reservation(uuid), public._seller_order_for_caller(uuid), public.new_order_code() from anon, authenticated, public;`);
    for (const [uid, role] of [[ADMIN, "admin"], [BUYER, "customer"], [BUYER2, "customer"], [SELLER_A, "seller"], [SELLER_B, "seller"]] as const) {
      adminFile(`insert into auth.users (id, email) values ('${uid}', '${uid}@t.dev');
        insert into public.profiles (id, role) values ('${uid}', '${role}') on conflict (id) do update set role = excluded.role;`);
    }
    for (let n = 20; n < 30; n++) // extra buyers for the "many users, one item" tests
      adminFile(`insert into auth.users (id, email) values ('${U(n)}', '${U(n)}@t.dev'); insert into public.profiles (id, role) values ('${U(n)}', 'customer') on conflict do nothing;`);
    adminFile(`
      insert into public.sellers (id, owner_id, shop_name, slug, status, commission_pct) values
        ('${SHOP_A}', '${SELLER_A}', 'A', 'a', 'approved', 12.5), ('${SHOP_B}', '${SELLER_B}', 'B', 'b', 'approved', 8);
      insert into public.products (id, seller_id, title, title_fa, status) values
        ('${PROD_A}', '${SHOP_A}', 'a', 'الف', 'active'), ('${PROD_B}', '${SHOP_B}', 'b', 'ب', 'active');
      insert into public.product_variants (id, product_id, sku, size, color, price, is_active) values
        ('${V_A1}', '${PROD_A}', 'A1', 'M', 'Black', 1234567, true), ('${V_B1}', '${PROD_B}', 'B1', 'M', 'Red', 999999, true);
      insert into public.inventory (variant_id, quantity) values ('${V_A1}', 100), ('${V_B1}', 100);`);
  }, 120_000);
  afterAll(() => { try { admin(`drop database if exists ${DB}`, "postgres"); } catch { /* ignore */ } });

  /** Widens the check->insert window so overlapping requests are guaranteed to interleave. */
  const slowInsert = (on: boolean) => adminFile(on
    ? `create or replace function public._slow() returns trigger language plpgsql as $f$ begin perform pg_sleep(0.5); return new; end $f$;
       drop trigger if exists zz_slow on public.orders;
       create trigger zz_slow before insert on public.orders for each row execute function public._slow();`
    : `drop trigger if exists zz_slow on public.orders; drop function if exists public._slow();`);

  describe("create_order idempotency under real concurrency", () => {
    it("6 parallel requests, same user + same key -> all succeed with the SAME order; one order, one reservation", async () => {
      reset(V_A1, 100); slowInsert(true);
      try {
        const rs = await Promise.all(Array.from({ length: 6 }, () => create(BUYER, items([V_A1, 2]), "same-key")));
        expect(rs.map((r) => r.err)).toEqual(Array(6).fill(""));
        expect(rs.every((r) => r.code === 0)).toBe(true);
        expect(new Set(rs.map(id)).size).toBe(1);
        expect(new Set(rs.map((r) => r.out)).size).toBe(1); // identical id, code and totals
        expect(ordersOf(BUYER)).toBe("1");
        expect(reserved(V_A1)).toBe(2);
        expect(admin(`select count(*) from public.order_items`)).toBe("1");
      } finally { slowInsert(false); }
    }, 60_000);

    it("mandatory key on real PostgreSQL: NULL / blank / whitespace-only keys are rejected and create nothing", async () => {
      reset(V_A1, 100);
      for (const k of [null, "", "   ", "\t \n"]) {
        const r = await create(BUYER, items([V_A1, 1]), k);
        expect(r.code).not.toBe(0);
        expect(r.err).toMatch(/IDEMPOTENCY_KEY_REQUIRED/);
      }
      expect(ordersOf(BUYER)).toBe("0");
      expect(reserved(V_A1)).toBe(0);
    }, 30_000);

    it("same key + same payload in parallel: ONE order, all callers get it, one reservation, one stored hash", async () => {
      reset(V_A1, 100); slowInsert(true);
      try {
        const rs = await Promise.all(Array.from({ length: 5 }, () => create(BUYER, items([V_A1, 2]), "fp-same")));
        expect(rs.every((r) => r.code === 0), rs.map((r) => r.err).join("|")).toBe(true);
        expect(new Set(rs.map((r) => r.out)).size).toBe(1);
        expect(ordersOf(BUYER)).toBe("1");
        expect(reserved(V_A1)).toBe(2);
        expect(admin(`select request_hash ~ '^[0-9a-f]{64}$' from public.orders`)).toBe("t");
      } finally { slowInsert(false); }
    }, 60_000);

    it("same key + DIFFERENT payloads in parallel: exactly one payload wins, the other is rejected, no second order, reservation is the winner's only", async () => {
      reset(V_A1, 100); slowInsert(true);
      try {
        const reqs = [2, 3, 2, 3, 2, 3].map((q) => ({ q, p: create(BUYER, items([V_A1, q]), "fp-diff") }));
        const rs = await Promise.all(reqs.map(async (r) => ({ q: r.q, res: await r.p })));
        const okQ = new Set(rs.filter((r) => r.res.code === 0).map((r) => r.q));
        expect(okQ.size).toBe(1);                              // only one payload ever succeeded
        const winner = [...okQ][0];
        const losers = rs.filter((r) => r.q !== winner);
        expect(losers.length).toBe(3);
        expect(losers.every((r) => r.res.code !== 0 && /IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD/.test(r.res.err))).toBe(true);
        expect(new Set(rs.filter((r) => r.q === winner).map((r) => r.res.out)).size).toBe(1); // winner's callers share one order
        expect(ordersOf(BUYER)).toBe("1");
        expect(reserved(V_A1)).toBe(winner);
        expect(admin(`select quantity from public.order_items`)).toBe(String(winner));
      } finally { slowInsert(false); }
    }, 60_000);

    it("same key + different ADDRESS in parallel: one order, the other rejected", async () => {
      reset(V_A1, 100); slowInsert(true);
      try {
        const other = `'{"full_name":"A","phone":"09123456780","city":"Shiraz","address_line":"Azadi st 1"}'::jsonb`;
        const [a, b] = await Promise.all([create(BUYER, items([V_A1, 1]), "fp-addr"), create(BUYER, items([V_A1, 1]), "fp-addr", other)]);
        expect([a.code, b.code].sort()).toEqual([0, 1]);
        expect([a.err, b.err].join("")).toMatch(/IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD/);
        expect(ordersOf(BUYER)).toBe("1");
        expect(reserved(V_A1)).toBe(1);
      } finally { slowInsert(false); }
    }, 60_000);

    it("sequential replay with a different payload after the first committed: rejected, original untouched", async () => {
      reset(V_A1, 100);
      const first = await create(BUYER, items([V_A1, 2]), "fp-seq");
      const bad = await create(BUYER, items([V_A1, 5]), "fp-seq");
      expect(bad.code).not.toBe(0);
      expect(bad.err).toMatch(/IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD/);
      expect((await create(BUYER, items([V_A1, 2]), "fp-seq")).out).toBe(first.out);
      expect(ordersOf(BUYER)).toBe("1");
      expect(reserved(V_A1)).toBe(2);
    }, 30_000);

    it("same key, two DIFFERENT users in parallel -> two independent orders", async () => {
      reset(V_A1, 100); slowInsert(true);
      try {
        const [a, b] = await Promise.all([create(BUYER, items([V_A1, 1]), "shared"), create(BUYER2, items([V_A1, 3]), "shared")]);
        expect([a.code, b.code]).toEqual([0, 0]);
        expect(id(a)).not.toBe(id(b));
        expect(reserved(V_A1)).toBe(4);
        expect([ordersOf(BUYER), ordersOf(BUYER2)]).toEqual(["1", "1"]);
      } finally { slowInsert(false); }
    }, 60_000);

    it("two DIFFERENT keys for one user in parallel -> two independent orders", async () => {
      reset(V_A1, 100); slowInsert(true);
      try {
        const [a, b] = await Promise.all([create(BUYER, items([V_A1, 1]), "k-a"), create(BUYER, items([V_A1, 1]), "k-b")]);
        expect([a.code, b.code]).toEqual([0, 0]);
        expect(id(a)).not.toBe(id(b));
        expect(ordersOf(BUYER)).toBe("2");
        expect(reserved(V_A1)).toBe(2);
      } finally { slowInsert(false); }
    }, 60_000);

    it("retry after the first request succeeded returns the same order and reserves nothing more", async () => {
      reset(V_A1, 100);
      const a = await create(BUYER, items([V_A1, 2]), "retry-ok");
      const b = await create(BUYER, items([V_A1, 2]), "retry-ok");
      expect(b.out).toBe(a.out);
      expect(reserved(V_A1)).toBe(2);
      expect(ordersOf(BUYER)).toBe("1");
    }, 30_000);

    it("retry after the first transaction FAILED creates a fresh order; the failure left nothing behind", async () => {
      reset(V_A1, 1);
      const bad = await create(BUYER, items([V_A1, 2]), "retry-fail"); // insufficient stock
      expect(bad.code).not.toBe(0);
      expect(bad.err).toMatch(/insufficient stock/);
      expect(ordersOf(BUYER)).toBe("0");
      expect(reserved(V_A1)).toBe(0);
      admin(`update public.inventory set quantity = 5 where variant_id = '${V_A1}'`);
      const ok = await create(BUYER, items([V_A1, 2]), "retry-fail");
      expect(ok.code).toBe(0);
      expect(ordersOf(BUYER)).toBe("1");
      expect(reserved(V_A1)).toBe(2);
    }, 30_000);

    it("a concurrent retry while the first request is still running waits for it and gets its order (timeout/reconnect case)", async () => {
      reset(V_A1, 100); slowInsert(true);
      try {
        const first = create(BUYER, items([V_A1, 2]), "late-retry");
        await new Promise((r) => setTimeout(r, 200)); // client "timed out" and retries while the server is still working
        const second = await create(BUYER, items([V_A1, 2]), "late-retry");
        expect(second.code).toBe(0);
        expect(second.out).toBe((await first).out);
        expect(ordersOf(BUYER)).toBe("1");
        expect(reserved(V_A1)).toBe(2);
      } finally { slowInsert(false); }
    }, 60_000);
  });

  describe("inventory under real concurrency", () => {
    it("10 different users buy the LAST unit at once -> exactly one succeeds, no oversell", async () => {
      reset(V_A1, 1);
      const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => create(U(20 + i), items([V_A1, 1]), `last-${i}`)));
      expect(rs.filter((r) => r.code === 0)).toHaveLength(1);
      expect(rs.filter((r) => r.code !== 0).every((r) => /insufficient stock/.test(r.err))).toBe(true);
      expect(reserved(V_A1)).toBe(1);
      expect(admin(`select count(*) from public.orders`)).toBe("1");
    }, 60_000);

    it("same variant reserved by many orders never exceeds stock", async () => {
      reset(V_A1, 7);
      const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => create(U(20 + i), items([V_A1, 2]), `many-${i}`)));
      const ok = rs.filter((r) => r.code === 0).length;
      expect(ok).toBe(3); // 3 x 2 = 6 <= 7, a 4th would need 8
      expect(reserved(V_A1)).toBe(6);
      expect(Number(admin(`select quantity - reserved from public.inventory where variant_id='${V_A1}'`))).toBe(1);
    }, 60_000);
  });

  describe("payment / expiry / cancellation races (service-role paths, real parallel connections)", () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const newOrder = async (uid: string, qty: number, key: string) => {
      const r = await create(uid, items([V_A1, qty]), key);
      expect(r.code, r.err).toBe(0);
      const [order_id, , , , grand] = r.out.split("|");
      return { id: order_id, grand };
    };
    const confirm = (o: { id: string; grand: string }, ref: string) =>
      psql(`select public.confirm_order_paid('${o.id}', 'gw', '${ref}', ${o.grand});`);
    const sweep = () => psql(`select public.run_expire_pending_orders();`);
    const snap = (id: string) => ({
      status: admin(`select status from public.orders where id='${id}'`),
      payments: Number(admin(`select count(*) from public.payments where order_id='${id}'`)),
      journals: Number(admin(`select count(distinct journal_id) from public.ledger_entries where order_id='${id}'`)),
      qty: Number(admin(`select quantity from public.inventory where variant_id='${V_A1}'`)),
      reserved: reserved(V_A1),
    });

    it("8 parallel duplicate payment callbacks (same ref): one payment, one journal, stock committed once", async () => {
      reset(V_A1, 10);
      const o = await newOrder(BUYER, 3, "pay-dup");
      const rs = await Promise.all(Array.from({ length: 8 }, () => confirm(o, "REF-1")));
      expect(rs.map((r) => r.err)).toEqual(Array(8).fill(""));
      expect(snap(o.id)).toEqual({ status: "paid", payments: 1, journals: 1, qty: 7, reserved: 0 });
    }, 60_000);

    it("two DIFFERENT provider references for one order in parallel: exactly one wins, the other is refused", async () => {
      reset(V_A1, 10);
      const o = await newOrder(BUYER, 2, "pay-two");
      const [a, b] = await Promise.all([confirm(o, "REF-A"), confirm(o, "REF-B")]);
      expect([a.code, b.code].sort()).toEqual([0, 1]);
      expect([a.err, b.err].join("")).toMatch(/cannot be paid|is paid/);
      expect(snap(o.id)).toEqual({ status: "paid", payments: 1, journals: 1, qty: 8, reserved: 0 });
    }, 60_000);

    it("expiry sweeps racing each other release a reservation exactly once", async () => {
      reset(V_A1, 10);
      const o = await newOrder(BUYER, 4, "exp-par");
      admin(`update public.orders set expires_at = now() - interval '1 minute' where id = '${o.id}'`);
      const rs = await Promise.all(Array.from({ length: 6 }, () => sweep()));
      expect(rs.every((r) => r.code === 0)).toBe(true);
      expect(rs.map((r) => Number(r.out)).reduce((a, b) => a + b, 0)).toBe(1); // only one sweeper got the row
      expect(snap(o.id)).toEqual({ status: "cancelled", payments: 0, journals: 0, qty: 10, reserved: 0 });
    }, 60_000);

    it("payment racing the expiry boundary: always exactly one consistent outcome (8 trials, random timing)", async () => {
      for (let t = 0; t < 8; t++) {
        reset(V_A1, 10);
        const o = await newOrder(BUYER, 2, `edge-${t}`);
        admin(`update public.orders set expires_at = clock_timestamp() + interval '350 milliseconds' where id = '${o.id}'`);
        const jitter = () => 200 + Math.floor(Math.random() * 300);
        const [c, e1, e2] = await Promise.all([
          wait(jitter()).then(() => confirm(o, `EDGE-${t}`)),
          wait(jitter()).then(sweep),
          wait(jitter()).then(sweep),
        ]);
        expect([e1.code, e2.code]).toEqual([0, 0]);
        await wait(400);
        await sweep(); // whatever is still pending and expired now gets released
        const s = snap(o.id);
        if (c.code === 0) expect(s, `trial ${t} (paid)`).toEqual({ status: "paid", payments: 1, journals: 1, qty: 8, reserved: 0 });
        else {
          expect(c.err, `trial ${t}`).toMatch(/order expired|cannot be paid/);
          expect(s, `trial ${t} (cancelled)`).toEqual({ status: "cancelled", payments: 0, journals: 0, qty: 10, reserved: 0 });
        }
      }
    }, 120_000);

    it("customer cancel racing a payment confirmation: exactly one wins, stock and ledger stay consistent", async () => {
      for (let t = 0; t < 6; t++) {
        reset(V_A1, 10);
        const o = await newOrder(BUYER, 2, `cx-${t}`);
        const cancel = psql(asUser(BUYER, `select public.cancel_order('${o.id}');`));
        const pay = confirm(o, `CX-${t}`);
        const [x, y] = await Promise.all([cancel, pay]);
        const s = snap(o.id);
        if (s.status === "paid") {
          expect(y.code).toBe(0);
          expect(x.code).not.toBe(0); // a paid order cannot be cancelled by the customer
          expect(s).toEqual({ status: "paid", payments: 1, journals: 1, qty: 8, reserved: 0 });
        } else {
          expect(s).toEqual({ status: "cancelled", payments: 0, journals: 0, qty: 10, reserved: 0 });
          expect(x.code).toBe(0);
          expect(y.code).not.toBe(0);
        }
      }
    }, 120_000);

    it("reconcile_ledger is clean after all of the above", () => {
      expect(admin(`select count(*) from public.reconcile_ledger()`)).toBe("0");
    });
  });
});
