// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: nav.replace }), usePathname: () => "/admin/login/" }));

import AdminLoginPage from "./page";
import { setOwnerPassword, getAdminSession } from "@/lib/admin-auth";
import { ADMIN_CONFIG } from "@/lib/admin-config";

let root: Root; let el: HTMLElement;
const set = (i: HTMLInputElement, v: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, v);
  i.dispatchEvent(new Event("input", { bubbles: true }));
});
const submit = async () => { await act(async () => { el.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 600)); }); };

beforeEach(async () => {
  localStorage.clear(); sessionStorage.clear(); nav.replace.mockClear();
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(createElement(AdminLoginPage)); });
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("admin login page (demo mode)", () => {
  const user = () => el.querySelector('input[autocomplete="username"]') as HTMLInputElement;
  const pass = () => el.querySelector('input[autocomplete="current-password"]') as HTMLInputElement;
  it("says it is a demo and that no owner password is set yet (without naming any credential)", () => {
    expect(el.querySelector('[role="note"]')?.textContent).toContain("حالت نمایشی");
    expect(el.querySelector('[role="note"]')?.textContent).toContain("رمز مالک تنظیم نشده");
  });
  it("password can be revealed without losing what was typed", async () => {
    await set(pass(), "abc123");
    await act(async () => (el.querySelector('button[aria-label="نمایش رمز عبور"]') as HTMLButtonElement).click());
    expect(pass().type).toBe("text");
    expect(pass().value).toBe("abc123");
  });
  it("wrong credentials: one generic alert, no session, no redirect", async () => {
    await setOwnerPassword("Right-pass1");
    await set(user(), ADMIN_CONFIG.ownerUsername); await set(pass(), "Wrong-pass1");
    await submit();
    expect(el.querySelector('[role="alert"]')?.textContent).toBe("نام کاربری یا رمز اشتباه است.");
    expect(getAdminSession()).toBeNull();
    expect(nav.replace).not.toHaveBeenCalled();
  });
  it("correct credentials: session set and redirect to /admin/", async () => {
    await setOwnerPassword("Right-pass1");
    await set(user(), ADMIN_CONFIG.ownerUsername); await set(pass(), "Right-pass1");
    await submit();
    expect(nav.replace).toHaveBeenCalledWith("/admin/");
    expect(getAdminSession()?.role).toBe("owner");
  });
});
