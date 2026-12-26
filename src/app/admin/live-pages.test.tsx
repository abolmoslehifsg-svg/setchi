// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// FAKE Supabase RPC client (mock): the pages must show what the "database" returned, honest errors, and no fake success.
const h = vi.hoisted(() => ({ handler: (async () => ({ data: null, error: null })) as (fn: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>, calls: [] as string[] }));
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown }) => createElement("a", { href: p.href }, p.children as never) }));
vi.mock("@/lib/supabase/client", () => ({
  isSupabaseConfigured: () => true,
  getSupabase: () => ({ rpc: async (fn: string, a?: Record<string, unknown>) => { h.calls.push(fn); return h.handler(fn, a); } }),
}));
vi.mock("@/lib/admin-auth", () => ({ adminAuthMode: () => "supabase", getAdminSession: () => ({ username: "a@b.c", role: "admin" }) }));
import Dashboard from "./page";
import Sellers from "./sellers/page";
import Finance from "./finance/page";

let root: Root; let el: HTMLElement;
const render = async (c: () => React.ReactElement) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => { root.render(c()); }); await act(async () => {}); };
const stats = { products: { total: 7, active: 5 }, sellers: { approved: 3, pending: 2 }, orders: { total: 4, pending_payment: 1, paid_count: 2, revenue_irr: 50000000 }, inventory_units: 42, visits: { today: 1, last24h: 2, last7d: 3, last30d: 4 }, recent_orders: [], top_products: [] };
beforeEach(() => { h.calls = []; localStorage.clear(); });
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("admin pages in Supabase mode (mock client)", () => {
  it("dashboard shows database values", async () => {
    h.handler = async () => ({ data: stats, error: null });
    await render(() => createElement(Dashboard));
    expect(h.calls).toContain("admin_dashboard_stats");
    expect(el.textContent).toContain("42");
    expect(el.textContent).toContain("۵٬۰۰۰٬۰۰۰");
  });
  it("dashboard shows an error with retry instead of numbers when the RPC fails", async () => {
    h.handler = async () => ({ data: null, error: { message: "permission denied" } });
    await render(() => createElement(Dashboard));
    expect(el.querySelector('[role="alert"]')).toBeTruthy();
    expect(el.textContent).toContain("تلاش دوباره");
    expect(el.textContent).not.toContain("42");
  });
  it("sellers: shows the list, and a failed status change is shown as an error (no success)", async () => {
    const row = { id: "s1", shop_name: "فروشگاه الف", slug: "a", status: "pending", commission_pct: 10, city: null, phone: null, created_at: "2026-01-01T00:00:00Z", product_count: 0 };
    h.handler = async (fn) => (fn === "admin_set_seller_status" ? { data: null, error: { message: "permission denied" } } : { data: [row], error: null });
    await render(() => createElement(Sellers));
    expect(el.textContent).toContain("فروشگاه الف");
    const approve = Array.from(el.querySelectorAll("button")).find((b) => b.textContent === "تأیید");
    expect(approve).toBeTruthy();
    await act(async () => { approve!.click(); });
    await act(async () => {});
    expect(h.calls).toContain("admin_set_seller_status");
    expect(el.querySelector('[role="alert"]')?.textContent).toContain("انجام نشد");
    expect(el.textContent).not.toContain("ثبت‌شده در دیتابیس");
  });
  it("finance shows database figures, nothing invented, and a failing RPC is an error", async () => {
    const summary = { payments: { verified_count: 3, verified_irr: 90000000, pending_count: 1, failed_count: 0, review_count: 0 }, revenue_irr: 90000000, commission_irr: 9000000, seller_payable_irr: 81000000, refunds: { requested_count: 0, requested_irr: 0, approved_irr: 0, refunded_irr: 0 }, settlements: { requested_irr: 0, paid_irr: 0 }, ledger_issues: 0 };
    h.handler = async (fn) => ({ data: fn === "admin_finance_summary" ? summary : [], error: null });
    await render(() => createElement(Finance));
    expect(h.calls).toContain("admin_finance_summary");
    expect(el.textContent).toContain("۹٬۰۰۰٬۰۰۰");
    act(() => root.unmount()); el.remove();
    h.handler = async () => ({ data: null, error: { message: "permission denied" } });
    await render(() => createElement(Finance));
    expect(el.querySelector('[role="alert"]')).toBeTruthy();
  });
});
