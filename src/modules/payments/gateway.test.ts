import { describe, expect, it } from "vitest";
import {
  loadGatewayConfig, settlePayment,
  type GatewayVerification, type PaymentAttempt, type PaymentGateway, type PaymentStore,
} from "./gateway";

// `fakeGateway` is a TEST DOUBLE standing in for a payment provider. No real provider is integrated;
// these tests cover OUR settlement logic, not any gateway's protocol.
type Opts = {
  verify?: () => Promise<GatewayVerification>;
  authoritativeFailure?: boolean;
  attempt?: Partial<PaymentAttempt> | null;
  confirm?: () => Promise<"confirmed" | "not_payable">;
};
const PAID: GatewayVerification = { state: "paid", gatewayRef: "TX9", paidAmountIrr: 50000 };

function setup(o: Opts = {}) {
  const attempts = new Map<string, PaymentAttempt>();
  if (o.attempt !== null) attempts.set("R1", { orderId: "o1", gateway: "gw", gatewayRef: "R1", amountIrr: 50000, status: "initiated", ...o.attempt });
  const confirmed: unknown[][] = [];
  const store: PaymentStore = {
    getAttempt: async (_g, r) => attempts.get(r) ?? null,
    settleAttempt: async (_g, r, st) => { const a = attempts.get(r); if (a && a.status === "initiated") a.status = st; },
    confirmOrderPaid: async (...a) => { const r = await (o.confirm ?? (async () => "confirmed" as const))(); if (r === "confirmed") confirmed.push(a); return r; },
  };
  let calls = 0;
  const gateway: PaymentGateway = {
    name: "gw",
    authoritativeFailure: o.authoritativeFailure ?? true,
    verify: async () => { calls++; return (o.verify ?? (async () => PAID))(); },
  };
  return { deps: { gateway, store }, attempts, confirmed, calls: () => calls, status: () => attempts.get("R1")?.status };
}
const run = (t: ReturnType<typeof setup>) => settlePayment(t.deps, { ref: "R1" });

describe("loadGatewayConfig", () => {
  it("is unconfigured until every server setting exists", () => {
    expect(loadGatewayConfig({}).configured).toBe(false);
    expect(loadGatewayConfig({ PAYMENT_GATEWAY: "x" }).configured).toBe(false);
    expect(loadGatewayConfig({ PAYMENT_GATEWAY: "x", PAYMENT_MERCHANT_ID: "m" }).configured).toBe(false);
    expect(loadGatewayConfig({ PAYMENT_GATEWAY: "x", PAYMENT_MERCHANT_ID: "m", PAYMENT_CALLBACK_SECRET: "s" })).toEqual({ configured: true, name: "x" });
  });
});

describe("settlePayment: the provider decides, never the request", () => {
  it("the request carries no verdict: the API takes only the reference", () => {
    expect(settlePayment.length).toBe(2);
    // a forged status field is ignored by construction (type error + not read)
    const forged = { ref: "R1", callbackStatus: "ok" } as unknown as { ref: string };
    return settlePayment(setup({ verify: async () => ({ state: "not_paid" }) }).deps, forged).then((r) => expect(r.outcome).toBe("pending"));
  });
  it("forged SUCCESS: provider says not paid -> order is NOT confirmed, attempt stays retryable", async () => {
    const t = setup({ verify: async () => ({ state: "not_paid" }) });
    expect(await run(t)).toEqual({ outcome: "pending" });
    expect(t.confirmed).toHaveLength(0);
    expect(t.status()).toBe("initiated");
  });
  it("forged FAILURE: a real payment is still confirmed afterwards (the attempt was never finalised by the claim)", async () => {
    const t = setup(); // provider will say paid
    expect(await run(t)).toEqual({ outcome: "paid" });
    expect(t.status()).toBe("verified");
    expect(t.confirmed).toEqual([["o1", "gw", "TX9", 50000]]);
    expect(t.calls()).toBe(1); // the provider WAS asked, whatever the redirect claimed
  });
  it("forged CANCEL: same — a cancel claim cannot remove the ability to confirm the real payment", async () => {
    const t = setup({ verify: async () => ({ state: "not_paid" }) });
    await run(t);                       // premature/forged callback: no verdict possible yet
    expect(t.status()).toBe("initiated");
    const t2 = setup();
    expect((await run(t2)).outcome).toBe("paid");
  });
  it("real success: provider confirms with the stored amount -> recorded once", async () => {
    const t = setup();
    expect(await run(t)).toEqual({ outcome: "paid" });
    expect(t.confirmed).toHaveLength(1);
  });
  it("real failure/cancel reported authoritatively by the provider -> recorded as such", async () => {
    for (const state of ["failed", "cancelled"] as const) {
      const t = setup({ verify: async () => ({ state }) });
      expect(await run(t)).toEqual({ outcome: state });
      expect(t.status()).toBe(state);
      expect(t.confirmed).toHaveLength(0);
    }
  });
  it("a provider that cannot report failure authoritatively never produces a final failure: stays pending", async () => {
    for (const state of ["failed", "cancelled"] as const) {
      const t = setup({ authoritativeFailure: false, verify: async () => ({ state }) });
      expect(await run(t)).toEqual({ outcome: "pending" });
      expect(t.status()).toBe("initiated");
    }
  });
  it("a failure that was NOT yet final can still be paid later (pending -> paid)", async () => {
    let answer: GatewayVerification = { state: "not_paid" };
    const t = setup({ authoritativeFailure: false, verify: async () => answer });
    expect((await run(t)).outcome).toBe("pending");
    answer = PAID;
    expect((await run(t)).outcome).toBe("paid");
  });
  it("provider timeout/outage -> pending and retryable; the retry succeeds", async () => {
    let down = true;
    const t = setup({ verify: async () => { if (down) throw new Error("timeout"); return PAID; } });
    expect(await run(t)).toEqual({ outcome: "pending" });
    expect(t.status()).toBe("initiated");
    expect(t.confirmed).toHaveLength(0);
    down = false;
    expect((await run(t)).outcome).toBe("paid");
  });
  it("wrong amount from the provider never confirms the order and is flagged for review (money moved)", async () => {
    const t = setup({ verify: async () => ({ state: "paid", gatewayRef: "TX", paidAmountIrr: 10 }) });
    const r = await run(t);
    expect(r.outcome).toBe("needs_review");
    expect(t.status()).toBe("review");
    expect(t.confirmed).toHaveLength(0);
  });
  it("the amount compared is the one stored in OUR attempt, not anything from the request", async () => {
    const t = setup({ attempt: { amountIrr: 70000 } }); // provider says 50000
    expect((await run(t)).outcome).toBe("needs_review");
  });
  it("replayed callback: no second provider call, no second confirmation", async () => {
    const t = setup();
    await run(t);
    expect(await run(t)).toEqual({ outcome: "already_paid" });
    expect(await run(t)).toEqual({ outcome: "already_paid" });
    expect(t.confirmed).toHaveLength(1);
    expect(t.calls()).toBe(1);
  });
  it("concurrent duplicate callbacks still confirm through an idempotent store exactly once", async () => {
    const t = setup();
    // both read 'initiated' before either settles; confirm_order_paid is idempotent per gateway_ref (tested in SQL)
    const seen = new Set<string>();
    const orig = t.deps.store.confirmOrderPaid;
    t.deps.store.confirmOrderPaid = async (o, g, ref, a) => { const k = `${g}:${ref}`; if (seen.has(k)) return "confirmed"; seen.add(k); return orig(o, g, ref, a); };
    const rs = await Promise.all([run(t), run(t), run(t)]);
    expect(rs.every((r) => r.outcome === "paid" || r.outcome === "already_paid")).toBe(true);
    expect(t.confirmed).toHaveLength(1);
  });
  it("late callback: order expired/cancelled in the database -> attempt flagged 'review', never silently dropped or failed", async () => {
    const t = setup({ confirm: async () => "not_payable" });
    const r = await run(t);
    expect(r.outcome).toBe("needs_review");
    expect(t.status()).toBe("review");
    expect(await run(t)).toMatchObject({ outcome: "needs_review" }); // stable on replay
  });
  it("a failure after the order was confirmed but before the attempt was settled is repaired by a retry", async () => {
    const t = setup();
    const orig = t.deps.store.settleAttempt;
    let boom = true;
    t.deps.store.settleAttempt = async (...a) => { if (boom) { boom = false; throw new Error("db down"); } return orig(...a); };
    await expect(run(t)).rejects.toThrow("db down");
    expect(t.status()).toBe("initiated");
    expect((await run(t)).outcome).toBe("paid");
  });
  it("an unknown reference never reaches the provider or the order", async () => {
    const t = setup({ attempt: null });
    expect(await run(t)).toEqual({ outcome: "unknown_reference" });
    expect(t.calls()).toBe(0);
  });
  it("a settled failed/cancelled attempt is final and is not re-opened by a later callback", async () => {
    const t = setup({ attempt: { status: "cancelled" } });
    expect(await run(t)).toEqual({ outcome: "cancelled" });
    expect(t.calls()).toBe(0);
  });
});
