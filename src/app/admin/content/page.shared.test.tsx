// @vitest-environment jsdom
// /admin/content in shared mode with a FAKE Supabase (mock): real success/failure reporting, no fake "saved", local draft stays local.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

type R = { data: unknown; error: { code?: string; message: string } | null };
let rpc: (fn: string, a?: Record<string, unknown>) => Promise<R>;
const calls: [string, Record<string, unknown> | undefined][] = [];
vi.mock("@/lib/supabase/client", () => ({
  isSupabaseConfigured: () => true,
  getSupabase: () => ({ rpc: (f: string, a?: Record<string, unknown>) => { calls.push([f, a]); return rpc(f, a); } }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLDivElement;
beforeEach(() => { vi.resetModules(); calls.length = 0; localStorage.clear(); host = document.createElement("div"); document.body.appendChild(host); });
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; localStorage.clear(); });

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
async function mount() {
  const Page = (await import("@/app/admin/content/page")).default;
  await act(async () => { root = createRoot(host); root.render(createElement(Page)); });
  await settle();
}
const btn = (t: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes(t))!;
const click = (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); await new Promise((r) => setTimeout(r, 5)); });
const typeInto = (el: HTMLInputElement | HTMLTextAreaElement, v: string) => act(async () => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const goFooter = () => click(btn("فوتر"));
const emailInput = () => [...host.querySelectorAll("label")].find((l) => l.textContent?.includes("ایمیل عمومی"))!.querySelector("input")!;

describe("/admin/content (shared mode)", () => {
  it("shows the published state, publishes through the admin RPC and reports the confirmed revision", async () => {
    let rev = 2;
    rpc = async (fn) => fn === "cms_get_published" ? { data: { revision_number: rev, content: { settings: { contactEmail: "old@example.com" } } }, error: null } : (rev = 3, { data: { revision_number: 3 }, error: null });
    await mount();
    expect(host.querySelector("[data-testid=shared-status]")!.textContent).toContain("نسخهٔ منتشرشده 2");
    await goFooter();
    await typeInto(emailInput(), "new@example.com");
    await click(btn("انتشار برای همه"));
    const pub = calls.find(([f]) => f === "cms_publish_site_settings")!;
    expect((pub[1]!.p_settings as Record<string, unknown>).contactEmail).toBe("new@example.com");
    expect(pub[1]!.p_expected_revision).toBe(2);
    expect(host.querySelector("[role=status]")!.textContent).toContain("نسخهٔ 3");
    expect(localStorage.getItem("setchi_site_content_draft_v1")).toBeNull(); // draft cleared after a confirmed publish
    expect(localStorage.getItem("setchi_site_content_v2")).toBeNull();      // localStorage is not the content store
  });
  it("a refused publish (not an admin) is reported as a failure and nothing is claimed as published", async () => {
    rpc = async (fn) => fn === "cms_get_published" ? { data: null, error: null } : { data: null, error: { code: "42501", message: "not allowed" } };
    await mount();
    await goFooter();
    await typeInto(emailInput(), "x@example.com");
    await click(btn("انتشار برای همه"));
    expect(host.querySelector("[role=alert]")!.textContent).toContain("منتشر نشد");
    expect(host.querySelector("[role=alert]")!.textContent).toContain("دسترسی");
    expect(host.querySelector("[role=status]")).toBeNull();
    expect(localStorage.getItem("setchi_site_content_draft_v1")).not.toBeNull(); // the unsubmitted edit stays a local draft only
  });
  it("invalid input is rejected before any request is made", async () => {
    rpc = async () => ({ data: null, error: null });
    await mount();
    await goFooter();
    await typeInto(emailInput(), "not-an-email");
    await click(btn("انتشار برای همه"));
    expect(calls.some(([f]) => f === "cms_publish_site_settings")).toBe(false);
    expect(host.querySelector("[role=alert]")!.textContent).toContain("contactEmail");
  });
  it("when the published content cannot be read, publishing is disabled (no blind overwrite)", async () => {
    rpc = async () => { throw new Error("offline"); };
    await mount();
    expect(host.querySelector("[data-testid=shared-status]")!.textContent).toContain("انتشار غیرفعال");
    expect((btn("انتشار برای همه") as HTMLButtonElement).disabled).toBe(true);
  });
  it("file uploads (base64 images) are not offered in shared mode", async () => {
    rpc = async () => ({ data: null, error: null });
    await mount();
    expect(host.querySelector("input[type=file]")).toBeNull();
  });
});
