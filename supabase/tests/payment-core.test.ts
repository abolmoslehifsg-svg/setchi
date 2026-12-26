import { describe, expect, it, vi } from "vitest";
import { handleCallback, handleInitiate, resolveProvider, ProviderNotConfigured, type AttemptRow, type OrderRow, type PaymentDeps, type PaymentProvider } from "../functions/_shared/payment-core";
import { adapters } from "../functions/_shared/adapters";

// Unit tests of the payment rules with in-memory fakes (LOCAL; no provider, no Supabase). The fake provider below exists only in this file.
const ORDER = "00000000-0000-4000-8000-000000000001", USER = "u1";
const order = (o: Partial<OrderRow> = {}): OrderRow => ({ id: ORDER, user_id: USER, status: "pending_payment", grand_total: "18300000", expires_at: "2030-01-01T00:00:00Z", stock_state: "reserved", ...o });
const mkDeps = (o: OrderRow | null, a: AttemptRow | null = null, confirm: () => Promise<void> = async () => {}) => {
  const d = {
    getOrder: vi.fn(async () => o), getAttempt: vi.fn(async () => a), recordAttempt: vi.fn(async () => {}), settleAttempt: vi.fn(async () => {}),
    confirmPaid: vi.fn(confirm), now: () => Date.parse("2026-12-26T00:00:00Z"),
  };
  return d satisfies PaymentDeps;
};
const mkProvider = (verify: PaymentProvider["verify"] = async () => ({ status: "verified" })) => {
  const p = { name: "fake", initiate: vi.fn(async () => ({ ref: "REF12345", redirectUrl: "https://pay.example/x" })), verify: vi.fn(verify) } satisfies PaymentProvider;
  return p;
};

describe("no live provider is shipped", () => {
  it("the adapter registry is empty and resolving throws PROVIDER_NOT_CONFIGURED", () => {
    expect(Object.keys(adapters)).toEqual([]);
    expect(() => resolveProvider("anything", adapters)).toThrow(ProviderNotConfigured);
    expect(() => resolveProvider(undefined, adapters)).toThrow(ProviderNotConfigured);
  });
  it("initiate answers 503 and records nothing", async () => {
    const d = mkDeps(order());
    const r = await handleInitiate(d, () => resolveProvider("x", adapters), { userId: USER, orderId: ORDER, callbackBase: "https://f/cb" });
    expect(r).toEqual({ status: 503, body: { ok: false, code: "PROVIDER_NOT_CONFIGURED" } });
    expect(d.recordAttempt).not.toHaveBeenCalled();
  });
  it("callback answers 503 and settles nothing", async () => {
    const d = mkDeps(null, { order_id: ORDER, gateway: "g", gateway_ref: "REF12345", amount: 1, status: "initiated" });
    const r = await handleCallback(d, () => resolveProvider("x", adapters), { gateway: "g", ref: "REF12345", query: {} });
    expect(r.status).toBe(503);
    expect(d.settleAttempt).not.toHaveBeenCalled();
    expect(d.confirmPaid).not.toHaveBeenCalled();
  });
});

describe("handleInitiate", () => {
  const run = (o: OrderRow | null, userId: string | null = USER, id: unknown = ORDER) => {
    const d = mkDeps(o); const p = mkProvider();
    return handleInitiate(d, () => p, { userId, orderId: id, callbackBase: "https://f/cb" }).then((r) => ({ r, d, p }));
  };
  it("takes the amount from the order (never from the request) and records the attempt", async () => {
    const { r, d, p } = await run(order());
    expect(r).toEqual({ status: 200, body: { ok: true, redirectUrl: "https://pay.example/x" } });
    expect(p.initiate).toHaveBeenCalledWith(expect.objectContaining({ orderId: ORDER, amountIrr: 18_300_000 }));
    expect(d.recordAttempt).toHaveBeenCalledWith(ORDER, "fake", "REF12345");
  });
  it("rejects anonymous, bad ids, foreign / missing orders (same 404), unpayable and expired orders", async () => {
    expect((await run(order(), null)).r.status).toBe(401);
    expect((await run(order(), USER, "x")).r.status).toBe(400);
    expect((await run(order({ user_id: "other" }))).r).toMatchObject({ status: 404, body: { code: "ORDER_NOT_FOUND" } });
    expect((await run(null)).r.status).toBe(404);
    for (const o of [order({ status: "paid" }), order({ stock_state: "released" }), order({ grand_total: "0" })]) expect((await run(o)).r.status).toBe(409);
    expect((await run(order({ expires_at: "2026-12-25T00:00:00Z" }))).r.body.code).toBe("ORDER_EXPIRED");
  });
  it("rejected requests never reach the provider", async () => {
    const { p } = await run(order({ status: "cancelled" }));
    expect(p.initiate).not.toHaveBeenCalled();
  });
});

describe("handleCallback", () => {
  const attempt = (status = "initiated"): AttemptRow => ({ order_id: ORDER, gateway: "fake", gateway_ref: "REF12345", amount: "18300000", status });
  const run = (verify: PaymentProvider["verify"], d = mkDeps(null, attempt()), query: Record<string, string> = {}) => {
    const p = mkProvider(verify);
    return handleCallback(d, () => p, { gateway: "fake", ref: "REF12345", query }).then((r) => ({ r, d, p }));
  };
  it("verified ⇒ confirm_order_paid with the ATTEMPT's amount, then settle verified", async () => {
    const { r, d } = await run(async () => ({ status: "verified" }));
    expect(r.body).toEqual({ ok: true, status: "verified" });
    expect(d.confirmPaid).toHaveBeenCalledWith(ORDER, "fake", "REF12345", 18_300_000);
    expect(d.settleAttempt).toHaveBeenCalledWith("fake", "REF12345", "verified");
  });
  it("the query string never decides the outcome (Status=OK is ignored when verify says failed)", async () => {
    const { r, d, p } = await run(async () => ({ status: "failed" }), mkDeps(null, attempt()), { Status: "OK", status: "verified" });
    expect(r.body.status).toBe("failed");
    expect(d.confirmPaid).not.toHaveBeenCalled();
    expect(p.verify).toHaveBeenCalledWith(expect.objectContaining({ amountIrr: 18_300_000 }));
    expect(d.settleAttempt).toHaveBeenCalledWith("fake", "REF12345", "failed");
  });
  it("a replayed callback is a no-op (idempotent), whatever the first outcome was", async () => {
    for (const s of ["verified", "failed", "review"]) {
      const d = mkDeps(null, attempt(s));
      const { r, p } = await run(async () => ({ status: "verified" }), d);
      expect(r.body).toEqual({ ok: true, status: s, replay: true });
      expect(p.verify).not.toHaveBeenCalled();
      expect(d.confirmPaid).not.toHaveBeenCalled();
    }
  });
  it("money received but order can no longer take it ⇒ settled as review (visible), never as verified", async () => {
    const d = mkDeps(null, attempt(), async () => { throw new Error("order expired"); });
    const { r } = await run(async () => ({ status: "verified" }), d);
    expect(r.body.status).toBe("review");
    expect(d.settleAttempt).toHaveBeenCalledWith("fake", "REF12345", "review");
    expect(d.settleAttempt).not.toHaveBeenCalledWith("fake", "REF12345", "verified");
  });
  it("unknown attempt ⇒ 404; malformed reference ⇒ 400; nothing settled", async () => {
    const d = mkDeps(null, null); const p = mkProvider();
    expect((await handleCallback(d, () => p, { gateway: "fake", ref: "REF99999", query: {} })).status).toBe(404);
    expect((await handleCallback(d, () => p, { gateway: "fake", ref: 5, query: {} })).status).toBe(400);
    expect((await handleCallback(d, () => p, { gateway: "fake", ref: "x".repeat(300), query: {} })).status).toBe(400);
    expect(p.verify).not.toHaveBeenCalled();
    expect(d.settleAttempt).not.toHaveBeenCalled();
  });
  it("cancelled by the customer ⇒ settled cancelled, stock untouched", async () => {
    const { r, d } = await run(async () => ({ status: "cancelled" }));
    expect(r.body.status).toBe("cancelled");
    expect(d.confirmPaid).not.toHaveBeenCalled();
  });
});
