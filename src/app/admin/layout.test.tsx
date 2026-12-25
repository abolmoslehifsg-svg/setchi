// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ mode: "supabase" as "supabase" | "local", admin: { username: "a@b.c", role: "admin" } as null | { username: string; role: string }, replace: vi.fn(), refresh: vi.fn(), router: null as unknown as { replace: () => void } }));
h.router = { replace: h.replace };
vi.mock("next/navigation", () => ({ useRouter: () => h.router, usePathname: () => "/admin/" }));
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown }) => createElement("a", { href: p.href }, p.children as never) }));
vi.mock("@/lib/admin-auth", () => ({
  adminAuthMode: () => h.mode,
  refreshAdminSession: async () => { h.refresh(); return h.admin; },
  getAdminSession: () => h.admin,
  clearAdminSession: vi.fn(),
}));
import AdminLayout from "./layout";

let root: Root; let el: HTMLElement;
beforeEach(async () => {
  h.mode = "supabase"; h.admin = { username: "a@b.c", role: "admin" }; h.replace.mockClear(); h.refresh.mockClear();
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(createElement(AdminLayout, null, createElement("p", { id: "child" }, "secret panel"))); });
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("admin layout session handling", () => {
  it("renders the panel for a verified admin and labels the data as browser-local (not production data)", () => {
    expect(el.querySelector("#child")).toBeTruthy();
    expect(el.querySelector('[role="note"]')?.textContent).toContain("نمایشی");
    expect(h.replace).not.toHaveBeenCalled();
  });
  it("on window focus the session is re-validated; a revoked role / expired token leaves the panel at once (fail closed)", async () => {
    const before = h.refresh.mock.calls.length;
    h.admin = null; // role removed or token expired on the server
    await act(async () => { window.dispatchEvent(new Event("focus")); await Promise.resolve(); });
    expect(h.refresh.mock.calls.length).toBe(before + 1);
    expect(h.replace).toHaveBeenCalledWith("/admin/login/");
    expect(el.querySelector("#child")).toBeNull();
  });
  it("demo (local) mode does not poll the server", async () => {
    act(() => root.unmount()); el.remove();
    h.mode = "local"; h.refresh.mockClear();
    el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
    await act(async () => { root.render(createElement(AdminLayout, null, createElement("p", null, "x"))); });
    const n = h.refresh.mock.calls.length;
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(h.refresh.mock.calls.length).toBe(n);
    expect(el.querySelector('[role="note"]')?.textContent).toContain("حالت نمایشی");
  });

  it("Supabase mode hides the legacy browser-only CMS menu and keeps the labelled warning banner", () => {
    const hrefs = Array.from(el.querySelectorAll("a")).map((a) => a.getAttribute("href") || "");
    expect(hrefs.some((x) => x.startsWith("/admin/cms/"))).toBe(false);
    expect(hrefs).toEqual(expect.arrayContaining(["/admin/orders/", "/admin/sellers/", "/admin/comments/"]));
    expect(el.querySelector('[role="note"]')?.textContent).toContain("نمایشی");
  });
});
