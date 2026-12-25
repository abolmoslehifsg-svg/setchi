import { describe, expect, it } from "vitest";
import { fetchDashboardStats, listOrders, listSellers, listTeam, recordRemoteVisit, setSellerStatus, setUserRole, type LiveClient } from "./admin-live-client";

// FAKE rpc client (mock, not a Supabase project): checks argument mapping and that failures are never reported as success.
const fake = (impl: (fn: string, args?: Record<string, unknown>) => { data: unknown; error: { message: string; code?: string } | null }) => {
  const calls: { fn: string; args?: Record<string, unknown> }[] = [];
  const c: LiveClient = { rpc: async (fn, args) => { calls.push({ fn, args }); return impl(fn, args); } };
  return { c, calls };
};

describe("admin-live-client (mock client)", () => {
  it("returns data only from the RPC answer", async () => {
    const { c, calls } = fake(() => ({ data: { products: { total: 2, active: 1 } }, error: null }));
    const r = await fetchDashboardStats(c);
    expect(r.ok).toBe(true);
    expect(calls[0].fn).toBe("admin_dashboard_stats");
  });
  it("fails without a client (no local fallback)", async () => {
    for (const r of [await fetchDashboardStats(null), await listSellers(null), await listOrders(null), await listTeam(null), await setSellerStatus(null, "x", "approved"), await setUserRole(null, "x", "admin")]) {
      expect(r.ok).toBe(false);
    }
  });
  it("maps RPC errors and empty responses to failures", async () => {
    expect((await listSellers(fake(() => ({ data: null, error: { message: "permission denied", code: "42501" } })).c)).ok).toBe(false);
    expect((await listSellers(fake(() => ({ data: null, error: null })).c)).ok).toBe(false);
  });
  it("passes the expected arguments", async () => {
    const { c, calls } = fake(() => ({ data: [], error: null }));
    await listSellers(c, "pending");
    await listOrders(c, "paid", 10, 20);
    await setSellerStatus(c, "s1", "approved", 12);
    await setUserRole(c, "u1", "support_agent");
    expect(calls.map((x) => x.fn)).toEqual(["admin_list_sellers", "admin_list_orders", "admin_set_seller_status", "admin_set_user_role"]);
    expect(calls[0].args).toEqual({ p_status: "pending" });
    expect(calls[1].args).toEqual({ p_status: "paid", p_limit: 10, p_offset: 20 });
    expect(calls[2].args).toEqual({ p_id: "s1", p_status: "approved", p_commission: 12 });
    expect(calls[3].args).toEqual({ p_user: "u1", p_role: "support_agent" });
  });
  it("a thrown network error is a failure", async () => {
    const c: LiveClient = { rpc: () => { throw new TypeError("Failed to fetch"); } };
    expect((await fetchDashboardStats(c)).ok).toBe(false);
    expect(await recordRemoteVisit(c, "abcdefghijklmnop")).toBe(false);
  });
  it("recordRemoteVisit reports whether the ping was accepted", async () => {
    expect(await recordRemoteVisit(fake(() => ({ data: null, error: null })).c, "abcdefghijklmnop")).toBe(true);
    expect(await recordRemoteVisit(fake(() => ({ data: null, error: { message: "x" } })).c, "abcdefghijklmnop")).toBe(false);
    expect(await recordRemoteVisit(null, "abcdefghijklmnop")).toBe(false);
  });
});
