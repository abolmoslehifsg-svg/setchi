// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// FAKE Supabase RPC client (mock). Proves the UI reports exactly what the "database" answered; real RPC behaviour is covered by supabase/tests/commerce-admin.test.ts (PGlite).
const h = vi.hoisted(() => ({ fail: false, calls: [] as string[] }));
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown }) => createElement("a", { href: p.href }, p.children as never) }));
vi.mock("@/lib/supabase/client", () => ({
  isSupabaseConfigured: () => true,
  getSupabase: () => ({ rpc: async (fn: string) => {
    h.calls.push(fn);
    if (fn === "admin_list_shipments") return { data: { total: 1, rows: [{ seller_order_id: "so1", order_id: "o1", order_code: "SET-1", shop_name: "فروشگاه", status: "shipped", carrier: "پست", tracking_code: "T1", shipped_at: null, delivered_at: null, created_at: "2026-01-01T00:00:00Z" }] }, error: null };
    if (fn === "admin_confirm_delivery") return h.fail ? { data: null, error: { message: "permission denied" } } : { data: { id: "so1", status: "delivered", order_status: "delivered" }, error: null };
    return { data: [], error: null };
  } }),
}));
vi.mock("@/lib/admin-auth", () => ({ adminAuthMode: () => "supabase", getAdminSession: () => ({ username: "a@b.c", role: "admin" }) }));
import Logistics from "./logistics/page";

let root: Root; let el: HTMLElement;
afterEach(() => { act(() => root.unmount()); el.remove(); h.fail = false; h.calls = []; vi.unstubAllGlobals(); });
const render = async () => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => { root.render(createElement(Logistics)); }); await act(async () => {}); };
const clickText = async (t: string) => { const b = [...el.querySelectorAll("button")].find((x) => x.textContent === t); expect(b).toBeTruthy(); await act(async () => { b!.click(); }); await act(async () => {}); };

describe("admin logistics page (mock client)", () => {
  it("a confirmed delivery is reported only after the RPC succeeds", async () => {
    vi.stubGlobal("confirm", () => true);
    await render();
    expect(el.textContent).toContain("SET-1");
    await clickText("تأیید تحویل");
    expect(h.calls).toContain("admin_confirm_delivery");
    expect(el.textContent).toContain("تحویل در دیتابیس ثبت شد");
  });
  it("a failed delivery confirmation shows an error and no success text", async () => {
    vi.stubGlobal("confirm", () => true);
    h.fail = true;
    await render();
    await clickText("تأیید تحویل");
    expect(el.textContent).not.toContain("تحویل در دیتابیس ثبت شد");
    expect(el.querySelector('[role="alert"]')).toBeTruthy();
  });
  it("declining the confirm dialog makes no call", async () => {
    vi.stubGlobal("confirm", () => false);
    await render();
    await clickText("تأیید تحویل");
    expect(h.calls).not.toContain("admin_confirm_delivery");
  });
});
