import { describe, expect, it } from "vitest";
import { attemptKey, fetchOrderStatus, mapOrderError, placeServerOrder, validateOrderRequest, type OrderRequest, type RpcClient } from "./orders-client";

const V1 = "00000000-0000-4000-8000-000000000301";
const base: OrderRequest = {
  customer: { name: "Ali", phone: "+98 912 345 6780", city: "Tehran", address: "Azadi st. 1" },
  lines: [{ variantId: V1, quantity: 2 }], note: " hi ", idempotencyKey: "k1",
};
// Test double for the Supabase client: it records the exact RPC payload (the real RPC is covered by supabase/tests/commerce.test.ts).
function fake(reply: { data?: unknown; error?: { message: string; code?: string } | null } | Error) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const sb: RpcClient = {
    rpc: async (fn, args) => { calls.push({ fn, args }); if (reply instanceof Error) throw reply; return { data: reply.data ?? null, error: reply.error ?? null }; },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: (reply as { data?: unknown }).data ?? null, error: null }) }) }) }),
  };
  return { sb, calls };
}

describe("placeServerOrder", () => {
  it("sends variant ids and quantities only (never prices/totals) with a normalised phone and the idempotency key", async () => {
    const f = fake({ data: [{ order_id: "o", order_code: "ST-1", subtotal: "100", shipping_total: 5, grand_total: 105 }] });
    const r = await placeServerOrder(f.sb, base);
    expect(r).toEqual({ ok: true, orderId: "o", code: "ST-1", subtotalIrr: 100, shippingIrr: 5, totalIrr: 105 });
    const a = f.calls[0].args;
    expect(f.calls[0].fn).toBe("create_order");
    expect(a.p_items).toEqual([{ variant_id: V1, quantity: 2 }]);
    expect((a.p_address as { phone: string }).phone).toBe("09123456780");
    expect(a.p_idempotency_key).toBe("k1");
    expect(a.p_note).toBe("hi");
    expect(JSON.stringify(a)).not.toMatch(/price|total/i);
  });
  it.each([
    [{ ...base, customer: { ...base.customer, phone: "123" } }],
    [{ ...base, customer: { ...base.customer, name: " " } }],
    [{ ...base, lines: [] }],
    [{ ...base, lines: [{ variantId: "p1", quantity: 1 }] }],
    [{ ...base, lines: [{ variantId: V1, quantity: 11 }] }],
    [{ ...base, lines: [{ variantId: V1, quantity: 1.5 }] }],
    [{ ...base, idempotencyKey: "" }],
  ])("rejects invalid input before any network call", async (req) => {
    const f = fake({});
    const r = await placeServerOrder(f.sb, req as OrderRequest);
    expect(r).toMatchObject({ ok: false, kind: "validation" });
    expect(f.calls).toHaveLength(0);
    expect(validateOrderRequest(req as OrderRequest)).not.toBeNull();
  });
  it.each([
    [{ message: "insufficient stock", code: "P0001" }, "stock", false],
    [{ message: "one or more items are unavailable", code: "P0002" }, "unavailable", false],
    [{ message: "not authenticated", code: "28000" }, "auth", false],
    [{ message: "invalid mobile number", code: "22023" }, "validation", false],
    [{ message: "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD", code: "P0409" }, "conflict", false],
    [{ message: "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD" }, "conflict", false],
    [{ message: "IDEMPOTENCY_KEY_REQUIRED", code: "22023" }, "validation", false],
    [{ message: "TypeError: Failed to fetch" }, "network", true],
    [{ message: "weird" }, "unknown", true],
  ])("maps error %j to %s", async (error, kind, retryable) => {
    expect(mapOrderError(error)).toMatchObject({ ok: false, kind, retryable });
    const r = await placeServerOrder(fake({ error }).sb, base);
    expect(r).toMatchObject({ ok: false, kind });
  });
  it("a thrown transport error is a retryable network failure", async () => {
    expect(await placeServerOrder(fake(new Error("boom")).sb, base)).toMatchObject({ ok: false, kind: "network", retryable: true });
  });
  it("a malformed server reply is never reported as success", async () => {
    expect(await placeServerOrder(fake({ data: [{ order_id: "o" }] }).sb, base)).toMatchObject({ ok: false });
    expect(await placeServerOrder(fake({ data: [{ order_id: "o", order_code: "c", subtotal: 1.5, shipping_total: 0, grand_total: 1.5 }] }).sb, base)).toMatchObject({ ok: false });
  });
});

describe("attemptKey (duplicate-submit protection)", () => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  it("same cart -> same key; changed cart -> new key; corrupted storage -> new key", () => {
    const s = mem(); let n = 0; const make = () => `key${++n}`;
    expect(attemptKey("A", s, make)).toBe("key1");
    expect(attemptKey("A", s, make)).toBe("key1");
    expect(attemptKey("B", s, make)).toBe("key2");
    s.setItem("setchi_order_attempt_v1", "{not json");
    expect(attemptKey("B", s, make)).toBe("key3");
  });
});

describe("fetchOrderStatus", () => {
  it("returns the real row; null when RLS hides it", async () => {
    expect(await fetchOrderStatus(fake({ data: { status: "pending_payment", expires_at: "x", grand_total: "105" } }).sb, "o")).toEqual({ status: "pending_payment", expiresAt: "x", totalIrr: 105 });
    expect(await fetchOrderStatus(fake({}).sb, "o")).toBeNull();
  });
});
