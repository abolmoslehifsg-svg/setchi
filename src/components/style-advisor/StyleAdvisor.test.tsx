// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { LiveProduct } from "@/data/products";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ s: { products: [] as unknown[], ready: true, error: null as string | null } }));
vi.mock("@/lib/use-live-catalog", () => ({ useLiveCatalog: () => ({ products: h.s.products, ready: h.s.ready, error: h.s.error, source: "db", reload: () => {} }) }));

import { StyleAdvisor } from "./StyleAdvisor";
import { PROFILE_STORAGE_KEY } from "@/lib/style-advisor/profile";

const P = (id: string, category: string, over: Partial<LiveProduct> = {}): LiveProduct => ({
  id, name: id, nameFa: `محصول-${id}`, description: "", descriptionFa: "", category, price: 500_000, sizes: ["M", "L"], colors: ["Black"], images: ["/x.jpg"], tags: [], status: "open", ...over,
});

let root: Root; let el: HTMLElement;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });
const q = (s: string) => el.querySelector(s);
const btn = (t: string) => Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes(t)) as HTMLButtonElement;
const click = (n: Element) => act(() => { n.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const submit = () => act(() => { (q("form") as HTMLFormElement).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
function type(n: Element | null, v: string) {
  act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(n, v); n!.dispatchEvent(new Event("input", { bubbles: true })); });
}

beforeEach(async () => {
  localStorage.clear(); h.s.products = [P("a", "hoodie"), P("b", "cargo-pants", { colors: ["Khaki"] }), P("out", "hoodie", { stock: 0 })]; h.s.ready = true; h.s.error = null;
  (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => "blob:x"; (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {};
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  act(() => root.render(createElement(StyleAdvisor))); await tick();
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("StyleAdvisor UI", () => {
  it("shows the intro and the form, no results, no requests and nothing stored until the user acts", () => {
    expect(el.textContent).toContain("اختیاری");
    expect(q("form")).not.toBeNull();
    expect(el.textContent).not.toContain("پیشنهادها برای تو");
    expect(localStorage.length).toBe(0);
  });
  it("an empty submit explains that one choice is needed (no error state, no results)", async () => {
    await submit();
    expect(q('[role="status"]')?.textContent).toMatch(/حداقل یکی/);
    expect(el.textContent).not.toContain("پیشنهادها برای تو");
  });
  it("invalid numbers show field errors and block the results", async () => {
    type(q("#heightCm"), "50"); click(btn("استریت")); await submit();
    expect(q("#heightCm-err")?.textContent).toMatch(/120/);
    expect(el.textContent).not.toContain("پیشنهادها برای تو");
  });
  it("valid input shows tips and only real, orderable catalog products linking to their detail page; nothing is stored by default", async () => {
    click(btn("استریت")); click(btn("سیاه")); await submit();
    expect(el.textContent).toContain("پیشنهادها برای تو");
    const links = Array.from(el.querySelectorAll("a")).map((a) => a.getAttribute("href") ?? "").filter((h) => h.includes("products"));
    const names = el.textContent ?? "";
    expect(names).toContain("محصول-a");
    expect(names).not.toContain("محصول-out");
    expect(links.length).toBeGreaterThan(0);
    expect(localStorage.length).toBe(0);
  });
  it("empty catalog and catalog error are explained, tips still shown", async () => {
    h.s.products = [];
    act(() => root.render(createElement(StyleAdvisor, { key: "1" }))); await tick();
    click(btn("کژوال")); await submit();
    expect(el.textContent).toMatch(/محصول موجودی .* پیدا نشد/);
    h.s.error = "خطای شبکه";
    act(() => root.render(createElement(StyleAdvisor, { key: "2" }))); await tick();
    click(btn("کژوال")); await submit();
    expect(q('[role="alert"]')?.textContent).toContain("خطای شبکه");
    expect(el.textContent).toContain("کژوال");
  });
  it("saving is opt-in; the saved data holds no photo; 'delete saved data' removes it", async () => {
    click(btn("کژوال"));
    click(q('input[type="checkbox"]')!); await submit();
    const saved = JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY) ?? "null");
    expect(saved).toMatchObject({ styles: ["casual"] });
    expect(JSON.stringify(saved)).not.toMatch(/photo|blob|data:/);
    await click(btn("حذف اطلاعات ذخیره‌شده"));
    expect(localStorage.getItem(PROFILE_STORAGE_KEY)).toBeNull();
  });
  it("photo: a wrong type is rejected, a valid one is only previewed (no storage, no request)", async () => {
    const fetchSpy = vi.fn(); vi.stubGlobal("fetch", fetchSpy);
    const fileInput = q('input[type="file"]') as HTMLInputElement;
    const set = (f: File) => act(() => { Object.defineProperty(fileInput, "files", { value: [f], configurable: true }); fileInput.dispatchEvent(new Event("change", { bubbles: true })); });
    set(new File(["x"], "a.gif", { type: "image/gif" }));
    expect(q('[role="alert"]')?.textContent).toMatch(/JPG/);
    set(new File([new Uint8Array(10)], "a.jpg", { type: "image/jpeg" }));
    expect(q('img[alt="پیش‌نمایش عکس"]')).not.toBeNull();
    expect(localStorage.length).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
