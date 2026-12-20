// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown; className?: string }) => createElement("a", { href: p.href, className: p.className }, p.children as never) }));

import { OutfitItems, type OutfitRow } from "./OutfitItems";
import type { LiveProduct } from "@/data/products";

const prod = (id: string, over: Partial<LiveProduct> = {}): LiveProduct =>
  ({
    id, name: id, nameFa: `محصول ${id}`, description: "", descriptionFa: "", category: "hoodie",
    price: 1000, sizes: ["M", "L"], colors: ["مشکی"], images: ["/x.jpg"], tags: [], ...over,
  }) as LiveProduct;

const rows: OutfitRow[] = [
  { idx: 0, role: "top", productId: "a", product: prod("a") },
  { idx: 1, role: "bottom", productId: "b", product: prod("b", { stock: 0 }) },
];

let root: Root; let el: HTMLElement;
const render = async (props: Partial<Parameters<typeof OutfitItems>[0]> = {}) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  const all = { rows, selectedIdx: 0, onSelect: () => {}, wardrobeCounts: null, alternatives: [], onSwap: () => {}, ...props };
  await act(async () => { root.render(createElement(OutfitItems, all)); });
};
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("OutfitItems", () => {
  it("shows availability as text (not colour alone) and the selection state", async () => {
    const onSelect = vi.fn();
    await render({ onSelect });
    expect(el.textContent).toContain("موجود در فروشگاه");
    expect(el.textContent).toContain("ناموجود");
    const buttons = Array.from(el.querySelectorAll("li > button"));
    expect(buttons[0].getAttribute("aria-expanded")).toBe("true");
    expect(buttons[1].getAttribute("aria-expanded")).toBe("false");
    act(() => { buttons[1].dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it("links the selected piece to its existing product page", async () => {
    await render();
    expect(el.querySelector("a[href='/products/view/?id=a']")?.textContent).toContain("مشاهده محصول");
  });

  it("shows wardrobe hints only when wardrobe counts are provided", async () => {
    await render({ selectedIdx: -1 });
    expect(el.textContent).not.toContain("در کمد من");
    expect(el.textContent).not.toContain("نیاز به تکمیل");
    act(() => root.unmount()); el.remove();
    await render({ selectedIdx: -1, wardrobeCounts: { 0: 2, 1: 0 } });
    expect(el.textContent).toContain("در کمد من (2 تکه هم‌دسته)");
    expect(el.textContent).toContain("نیاز به تکمیل");
  });
});
