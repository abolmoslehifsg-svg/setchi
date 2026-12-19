// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { LiveProduct } from "@/data/products";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ products: [] as unknown[] }));
vi.mock("@/lib/use-live-catalog", () => ({ useLiveCatalog: () => ({ products: h.products, ready: true, error: null, source: "db", reload: () => {} }) }));

import { StyleAdvisor } from "./StyleAdvisor";

const P = (id: string, category: string, over: Record<string, unknown> = {}): LiveProduct => ({
  id, name: id, nameFa: `محصول-${id}`, description: "", descriptionFa: "", category, price: 500_000, sizes: ["S", "M", "L"], colors: ["Black"], images: ["/x.jpg"], tags: [], status: "open", ...over,
}) as LiveProduct;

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
  localStorage.clear();
  h.products = [
    P("verified", "hoodie", { source: "db", sizeChart: { M: { chestCm: 114 } }, variants: [{ id: "v1", size: "M", color: "Black", price: 1, available: 2 }] }),
    P("nofit", "hoodie", { source: "db", sizeChart: { S: { chestCm: 90 } }, variants: [{ id: "v2", size: "S", color: "Black", price: 1, available: 2 }] }),
    P("plain-pants", "cargo-pants", { sizes: ["30", "32"], colors: ["Olive"] }),
  ];
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  act(() => root.render(createElement(StyleAdvisor))); await tick();
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("StyleAdvisor refined results", () => {
  it("shows how each entered measurement was used, liked vs complementary colours with the limitation, size badges, outfits and the size exclusion count", async () => {
    type(q("#heightCm"), "175"); type(q("#chestCm"), "100"); type(q("#waistCm"), "81"); type(q("#inseamCm"), "80");
    click(btn("استریت")); click(btn("سیاه")); await submit(); await tick();
    const notes = q('[data-testid="measurement-notes"]')!.textContent!;
    for (const l of ["قد", "دور سینه", "دور کمر", "طول داخل پا"]) expect(notes).toContain(l);
    expect(notes).not.toContain("دور باسن");
    const colors = q('[data-testid="color-advice"]')!.textContent!;
    expect(colors).toContain("رنگ‌های مورد علاقه‌ی تو: سیاه");
    expect(colors).toContain("ایده‌های مکمل");
    expect(colors).toMatch(/تحلیل رنگ پوست/);
    expect(el.querySelector('[data-size-status="verified"]')?.textContent).toContain("تأییدشده با جدول سایز");
    expect(el.querySelector('[data-size-status="estimated"]')?.textContent).toContain("تقریبی");
    expect(el.textContent).not.toContain("محصول-nofit");
    expect(el.textContent).toMatch(/1 محصول به‌خاطر/);
    expect(q('[data-testid="outfits"]')).not.toBeNull();
  });
  it("without measurements the notes block and size badges' claims are absent, but results still appear", async () => {
    click(btn("کژوال")); await submit(); await tick();
    expect(q('[data-testid="measurement-notes"]')).toBeNull();
    expect(el.querySelector('[data-size-status="verified"]')).toBeNull();
    expect(el.textContent).toContain("محصول-verified");
  });
  it("the photo is still only a local preview", () => {
    expect(el.textContent).toMatch(/آپلود|ذخیره|تحلیل/);
  });
});
