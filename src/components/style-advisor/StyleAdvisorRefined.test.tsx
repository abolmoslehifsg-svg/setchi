// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { LiveProduct } from "@/data/products";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state = vi.hoisted(() => ({ products: [] as unknown[] }));
vi.mock("@/lib/use-live-catalog", () => ({
  useLiveCatalog: () => ({ products: state.products, ready: true, error: null, source: "db", reload: () => undefined }),
}));

import { StyleAdvisor } from "@/components/style-advisor/StyleAdvisor";

const product = (id: string, category: string, extra: Partial<LiveProduct> = {}): LiveProduct => ({
  id, name: id, nameFa: `محصول-${id}`, description: "", descriptionFa: "", category,
  price: 500_000, sizes: ["S", "M", "L"], colors: ["Black"], images: ["/x.jpg"], tags: [], status: "open", ...extra,
});

let root: Root;
let host: HTMLDivElement;
const waitForRender = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const button = (label: string) => Array.from(host.querySelectorAll("button")).find((item) => item.textContent?.includes(label)) as HTMLButtonElement;
const click = (element: Element) => act(() => { element.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const submit = () => act(() => { host.querySelector("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });

beforeEach(async () => {
  localStorage.clear();
  state.products = [product("hoodie", "hoodie"), product("cargo", "cargo-pants"), product("draft", "hoodie", { status: "draft" })];
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(createElement(StyleAdvisor)));
  await waitForRender();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("StyleAdvisor refined UI contract", () => {
  it("renders an optional form without showing recommendations before submission", () => {
    expect(host.querySelector("form")).not.toBeNull();
    expect(host.textContent).toContain("اختیاری");
    expect(host.textContent).not.toContain("پیشنهادها برای تو");
    expect(localStorage.length).toBe(0);
  });

  it("requires at least one choice and then shows recommendations from the live catalogue", async () => {
    submit();
    expect(host.textContent).toMatch(/حداقل یکی/);
    click(button("کژوال"));
    submit();
    await waitForRender();
    expect(host.textContent).toContain("پیشنهادها برای تو");
    expect(host.textContent).toContain("محصول-hoodie");
    expect(host.textContent).not.toContain("محصول-draft");
    expect(localStorage.length).toBe(0);
  });
});
