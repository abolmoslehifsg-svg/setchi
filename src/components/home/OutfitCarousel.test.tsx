// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ addItem: vi.fn() }));
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown; className?: string }) => createElement("a", { href: p.href, className: p.className }, p.children as never) }));
vi.mock("@/context/CartContext", () => ({ useCart: () => ({ addItem: h.addItem }) }));

import { OutfitCarousel } from "./OutfitCarousel";
import { outfits } from "@/data/outfits";

let root: Root; let el: HTMLElement;
const mount = async () => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => { root.render(createElement(OutfitCarousel, { outfits })); }); };
const addBtn = () => Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes("افزودن اقلام موجود")) as HTMLButtonElement;
afterEach(() => { act(() => root.unmount()); el.remove(); h.addItem.mockClear(); });

describe("OutfitCarousel", () => {
  it("does not add anything (and never reports success) until sizes/colours are chosen", async () => {
    await mount();
    act(() => { addBtn().dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(h.addItem).not.toHaveBeenCalled();
    expect(el.textContent).toContain("را انتخاب کن");
    expect(el.textContent).not.toContain("به سبد اضافه شد");
  });
  it("moves between looks and shows the item count and total", async () => {
    await mount();
    const first = el.querySelector("h3")?.textContent;
    const next = el.querySelector("button[aria-label='ست بعدی']") as HTMLButtonElement;
    act(() => { next.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(el.querySelector("h3")?.textContent).not.toBe(first);
    expect(el.textContent).toMatch(/قیمت کل ست \(\d+ تکه\)/);
  });
});
