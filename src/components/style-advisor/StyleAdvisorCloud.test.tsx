// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  user: null as null | { id?: string; username: string; displayName: string; source: "supabase" | "local" },
  mode: "supabase" as "supabase" | "local",
  remote: { ok: true, value: { profile: null as unknown, hasPhoto: false } } as { ok: boolean; value?: unknown; error?: string },
  calls: [] as string[],
  saveOk: true,
}));
vi.mock("@/lib/use-live-catalog", () => ({ useLiveCatalog: () => ({ products: [], ready: true, error: null, source: "db", reload: () => undefined }) }));
vi.mock("@/lib/customer-auth", () => ({ authMode: () => h.mode, useCustomerSession: () => ({ user: h.user, ready: true, refresh: () => undefined }) }));
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown }) => createElement("a", { href: p.href }, p.children as never) }));
vi.mock("@/lib/style-advisor/photo", () => ({ preparePhoto: async (f: File) => ({ blob: f, mime: f.type }) }));
vi.mock("@/lib/style-advisor/profile-sync", () => ({
  loadRemoteProfile: async (id: string) => { h.calls.push(`load:${id}`); return h.remote; },
  saveRemoteProfile: async (id: string) => { h.calls.push(`save:${id}`); return h.saveOk ? { ok: true, value: true } : { ok: false, error: "ذخیره در حساب ناموفق بود." }; },
  uploadRemotePhoto: async (id: string) => { h.calls.push(`upload:${id}`); return { ok: true, value: true }; },
  getRemotePhotoUrl: async (id: string) => { h.calls.push(`sign:${id}`); return { ok: true, value: "https://signed/photo" }; },
  deleteRemotePhoto: async (id: string) => { h.calls.push(`delphoto:${id}`); return { ok: true, value: true }; },
  deleteRemoteAll: async (id: string) => { h.calls.push(`delall:${id}`); return { ok: true, value: true }; },
}));

import { StyleAdvisor } from "./StyleAdvisor";

let root: Root; let el: HTMLElement;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 15)); });
const q = (s: string) => el.querySelector(s);
const btn = (t: string) => Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes(t)) as HTMLButtonElement | undefined;
const click = (n: Element) => act(() => { n.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const submit = () => act(() => { (q("form") as HTMLFormElement).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
const mount = async () => { act(() => root.render(createElement(StyleAdvisor))); await tick(); };

beforeEach(() => {
  localStorage.clear(); h.calls.length = 0; h.mode = "supabase"; h.saveOk = true;
  h.user = { id: "u1", username: "a@b.co", displayName: "A", source: "supabase" };
  h.remote = { ok: true, value: { profile: null, hasPhoto: false } };
  (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => "blob:preview";
  (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => undefined;
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("signed-in customer: data lives on the account", () => {
  it("loads the account copy into the form and shows the saved photo; nothing is written to this device", async () => {
    h.remote = { ok: true, value: { profile: { heightCm: 182, measurements: {}, styles: ["casual"], colors: [] }, hasPhoto: true } };
    await mount();
    expect((q("#heightCm") as HTMLInputElement).value).toBe("182");
    expect((q("img[alt='پیش‌نمایش عکس']") as HTMLImageElement).src).toBe("https://signed/photo");
    expect(h.calls).toEqual(["load:u1", "sign:u1"]);
    expect(btn("حذف عکس از حساب")).toBeTruthy();
    expect(btn("حذف اطلاعات و عکس از حساب")).toBeTruthy();
    expect(localStorage.length).toBe(0);
  });
  it("saving with the account option stores profile then photo remotely, not locally, and the suggestions still show", async () => {
    await mount();
    click(btn("کژوال")!);
    const file = new File([new Uint8Array(10)], "me.jpg", { type: "image/jpeg" });
    const input = q("input[type=file]") as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(q("label input[type=checkbox]")!.parentElement!.textContent).toContain("ذخیره در حساب من");
    click(q("label input[type=checkbox]")!);
    await submit(); await tick();
    expect(h.calls).toEqual(["load:u1", "save:u1", "upload:u1"]);
    expect(el.textContent).toContain("در حساب تو ذخیره شد");
    expect(localStorage.length).toBe(0);
    expect(q("[data-testid='photo-note']")!.textContent).toContain("خصوصی");
  });
  it("without the account option nothing is sent or stored", async () => {
    await mount();
    click(btn("کژوال")!);
    await submit(); await tick();
    expect(h.calls).toEqual(["load:u1"]);
    expect(localStorage.length).toBe(0);
  });
  it("a failed account save is reported and the suggestions are still shown", async () => {
    h.saveOk = false;
    await mount();
    click(btn("کژوال")!); click(q("label input[type=checkbox]")!);
    await submit(); await tick();
    expect(el.textContent).toContain("ذخیره در حساب ناموفق بود");
    expect(h.calls).not.toContain("upload:u1");
    expect(el.textContent).toContain("پیشنهادها");
  });
  it("the delete button removes everything from the account", async () => {
    h.remote = { ok: true, value: { profile: { heightCm: 182, measurements: {}, styles: ["casual"], colors: [] }, hasPhoto: false } };
    await mount();
    click(btn("حذف اطلاعات و عکس از حساب")!); await tick();
    expect(h.calls).toContain("delall:u1");
    expect(el.textContent).toContain("از حساب تو حذف شد");
    expect((q("#heightCm") as HTMLInputElement).value).toBe("");
  });
  it("removing a saved photo deletes it from the account", async () => {
    h.remote = { ok: true, value: { profile: null, hasPhoto: true } };
    await mount();
    click(btn("حذف عکس از حساب")!); await tick();
    expect(h.calls).toContain("delphoto:u1");
    expect(q("img[alt='پیش‌نمایش عکس']")).toBeNull();
  });
});

describe("not signed in", () => {
  it("Supabase mode: no remote calls, a login hint, the old device-only option", async () => {
    h.user = null;
    await mount();
    expect(h.calls).toEqual([]);
    expect(el.textContent).toContain("فقط روی همین دستگاه");
    expect(el.querySelector("a[href='/auth/login/']")).not.toBeNull();
    expect(q("[data-testid='photo-note']")!.textContent).toContain("وارد شو");
  });
  it("demo (local) mode and local sessions never touch the account functions", async () => {
    h.mode = "local"; h.user = { username: "demo", displayName: "demo", source: "local" };
    await mount();
    expect(h.calls).toEqual([]);
    expect(el.querySelector("a[href='/auth/login/']")).toBeNull();
  });
});
