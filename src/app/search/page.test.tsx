// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => {
  const s = {
    configured: false,
    log: [] as { kind: string; detail?: unknown }[],
    rpcResult: { data: [] as unknown, error: null as null | { message: string } },
    rows: [] as unknown[],
    stock: [] as unknown[],
    rpcDelay: 0,
  };
  const client = {
    rpc: async (fn: string, args: unknown) => {
      s.log.push({ kind: "rpc", detail: { fn, args } });
      if (s.rpcDelay) await new Promise((r) => setTimeout(r, s.rpcDelay));
      return s.rpcResult;
    },
    from: (table: string) => ({
      select: () => {
        s.log.push({ kind: "from", detail: table });
        const q: Record<string, unknown> = {
          eq: () => q, in: () => q, order: () => q,
          then: (res: (v: unknown) => unknown) => res({ data: table === "products" ? s.rows : table === "storefront_stock" ? s.stock : [], error: null }),
        };
        return q;
      },
    }),
  };
  return { s, client };
});
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => h.s.configured, getSupabase: () => (h.s.configured ? h.client : null) }));
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown }) => createElement("a", { href: p.href }, p.children as never) }));

import SearchPage from "./page";

let root: Root; let el: HTMLElement;
const sleep = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const input = () => el.querySelector("#site-search") as HTMLInputElement;
const type = async (v: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), v);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const cards = () => [...el.querySelectorAll("ul li a")] as HTMLAnchorElement[];

beforeEach(async () => {
  localStorage.clear(); h.s.configured = false; h.s.log = []; h.s.rpcResult = { data: [], error: null }; h.s.rows = []; h.s.stock = []; h.s.rpcDelay = 0;
  window.history.replaceState(null, "", "/search/");
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(createElement(SearchPage)); });
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("search page — demo mode (local catalog)", () => {
  it("has a labelled search landmark and starts with a hint, no results", () => {
    expect(el.querySelector('[role="search"]')).toBeTruthy();
    expect(el.querySelector('label[for="site-search"]')?.textContent).toContain("جست‌وجو");
    expect(cards()).toHaveLength(0);
    expect(el.textContent).toContain("نام محصول، برند یا دسته");
  });
  it("a 1-character query asks for more and shows nothing", async () => {
    await type("ه"); await sleep(450);
    expect(el.textContent).toContain("حداقل ۲ حرف");
    expect(cards()).toHaveLength(0);
  });
  it("finds products by name with price, availability and a detail link; updates the URL; counts results", async () => {
    await type("هودی"); await sleep(450);
    expect(cards().length).toBeGreaterThanOrEqual(2);
    expect(cards()[0].getAttribute("href")).toMatch(/^\/products\/view\/\?id=/);
    expect(cards()[0].textContent).toMatch(/هودی/);
    expect(cards()[0].textContent).toMatch(/تومان/);
    expect(cards()[0].textContent).toMatch(/موجود/);
    expect(window.location.search).toBe("?q=%D9%87%D9%88%D8%AF%DB%8C");
    expect(el.textContent).toMatch(/\d+ نتیجه/);
  });
  it("empty state for no matches, with a way to clear", async () => {
    await type("zzzzqqq"); await sleep(450);
    expect(el.textContent).toContain("نتیجه‌ای پیدا نشد");
    expect(cards()).toHaveLength(0);
  });
  it("the clear (×) button empties the input, restores focus and the hint; Escape also clears", async () => {
    await type("هودی"); await sleep(450);
    const clear = el.querySelector('button[aria-label="پاک کردن جست‌وجو"]') as HTMLButtonElement;
    expect(clear).toBeTruthy();
    await act(async () => clear.click());
    expect(input().value).toBe("");
    expect(document.activeElement).toBe(input());
    expect(cards()).toHaveLength(0);
    await type("هودی");
    await act(async () => { input().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(input().value).toBe("");
  });
  it("is debounced: typing quickly searches once, after the pause", async () => {
    const spy = vi.spyOn(window.history, "replaceState");
    for (const v of ["ه", "هو", "هود", "هودی"]) await type(v);
    const before = spy.mock.calls.length;
    await sleep(450);
    expect(cards().length).toBeGreaterThan(0);
    expect(spy.mock.calls.length).toBe(before); // no extra work after the settled search
    spy.mockRestore();
  });
  it("filters work without text (price range) and stay within the filter", async () => {
    await act(async () => { (el.querySelector('button[aria-controls="search-filters"]') as HTMLButtonElement).click(); });
    const max = [...el.querySelectorAll("#search-filters input")][2] as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(max, "1000000");
      max.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await sleep(450);
    expect(cards().length).toBeGreaterThan(0);
  });
  it("makes no network request in demo mode", async () => {
    await type("هودی"); await sleep(450);
    expect(h.s.log).toEqual([]);
  });
});

describe("search page — database mode (fake client, NOT a real Supabase)", () => {
  const P = "00000000-0000-4000-8000-0000000000a1";
  const V = "00000000-0000-4000-8000-00000000b001";
  beforeEach(async () => {
    act(() => root.unmount()); el.remove();
    h.s.configured = true;
    el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
    await act(async () => { root.render(createElement(SearchPage)); });
  });
  const row = { id: P, title: "Hoodie", title_fa: "هودی دیتابیس", description: "", description_fa: "", tags: [], status: "active", created_at: "x",
    category: { slug: "hoodie", name_fa: "هودی" }, brand: { name: "Acme", name_fa: "آکمه" }, sellers: { id: "s", shop_name: "shop", slug: "s", status: "approved" },
    product_images: [{ url: "https://x/y.jpg", sort_order: 0 }], product_variants: [{ id: V, sku: "A", size: "M", color: "Black", price: 8_900_000, is_active: true }] };

  it("uses the RPC, then loads only those ids + the stock view (never the whole catalog, never inventory); shows brand and DB price", async () => {
    h.s.rpcResult = { data: [{ product_id: P, total_count: 1 }], error: null };
    h.s.rows = [row]; h.s.stock = [{ variant_id: V, product_id: P, available: 4 }];
    await type("هودی"); await sleep(450);
    const kinds = h.s.log.map((l) => (l.kind === "rpc" ? "rpc" : String(l.detail)));
    expect(kinds).toContain("rpc");
    expect(kinds).not.toContain("inventory");
    expect(kinds.filter((k) => k === "products")).toHaveLength(1); // one id-filtered fetch after the RPC, not a catalog preload
    expect(cards()).toHaveLength(1);
    expect(cards()[0].textContent).toContain("آکمه");
    expect(cards()[0].textContent).toContain("۸۹۰");
    expect(cards()[0].textContent).toContain("موجود");
  });
  it("sold-out products are shown as unavailable (from the stock view)", async () => {
    h.s.rpcResult = { data: [{ product_id: P, total_count: 1 }], error: null };
    h.s.rows = [row]; h.s.stock = [{ variant_id: V, product_id: P, available: 0 }];
    await type("هودی"); await sleep(450);
    expect(cards()[0].textContent).toContain("ناموجود");
  });
  it("shows an error with retry when the server fails, and recovers", async () => {
    h.s.rpcResult = { data: [], error: { message: "boom" } };
    await type("هودی"); await sleep(450);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain("جست‌وجو انجام نشد");
    h.s.rpcResult = { data: [{ product_id: P, total_count: 1 }], error: null }; h.s.rows = [row]; h.s.stock = [{ variant_id: V, product_id: P, available: 2 }];
    await act(async () => { (el.querySelector('[role="alert"] button') as HTMLButtonElement).click(); });
    await sleep(50);
    expect(cards()).toHaveLength(1);
  });
  it("a stale (slower) answer never overwrites a newer search", async () => {
    h.s.rpcDelay = 300; h.s.rpcResult = { data: [{ product_id: P, total_count: 1 }], error: null }; h.s.rows = [row]; h.s.stock = [{ variant_id: V, product_id: P, available: 2 }];
    await type("هودی"); await sleep(380); // first request is in flight
    h.s.rpcDelay = 0; h.s.rpcResult = { data: [], error: null };
    await type("هودیی"); await sleep(800);
    expect(cards()).toHaveLength(0);
    expect(el.textContent).toContain("نتیجه‌ای پیدا نشد");
  });
  it("load more appends the next page using the current offset", async () => {
    h.s.rpcResult = { data: [{ product_id: P, total_count: 30 }], error: null }; h.s.rows = [row]; h.s.stock = [{ variant_id: V, product_id: P, available: 2 }];
    await type("هودی"); await sleep(450);
    const more = [...el.querySelectorAll("button")].find((b) => b.textContent === "نمایش بیشتر") as HTMLButtonElement;
    expect(more).toBeTruthy();
    await act(async () => more.click()); await sleep(50);
    const rpcs = h.s.log.filter((l) => l.kind === "rpc").map((l) => (l.detail as { args: { p_offset: number } }).args.p_offset);
    expect(rpcs).toEqual([0, 1]);
  });

  const rpcArgs = () => h.s.log.filter((l) => l.kind === "rpc").map((l) => (l.detail as { args: Record<string, unknown> }).args);
  const submit = () => act(async () => { el.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  const ready = () => { h.s.rpcResult = { data: [{ product_id: P, total_count: 1 }], error: null }; h.s.rows = [row]; h.s.stock = [{ variant_id: V, product_id: P, available: 2 }]; };

  it("pressing Enter during the debounce window sends exactly ONE request (no submit + debounce duplicate)", async () => {
    ready();
    await type("هودی"); await submit(); await sleep(500);
    expect(rpcArgs()).toHaveLength(1);
    expect(cards()).toHaveLength(1);
    await submit(); await sleep(100); // Enter again on an unchanged, already shown search: no repeat
    expect(rpcArgs()).toHaveLength(1);
  });
  it("retry after an error DOES repeat the same search (force)", async () => {
    h.s.rpcResult = { data: [], error: { message: "boom" } };
    await type("هودی"); await sleep(450);
    expect(rpcArgs()).toHaveLength(1);
    ready();
    await act(async () => { (el.querySelector('[role="alert"] button') as HTMLButtonElement).click(); }); await sleep(50);
    expect(rpcArgs()).toHaveLength(2);
  });
  it("changing a filter while 'load more' is in flight: the late page is dropped and the list restarts at offset 0", async () => {
    h.s.rpcResult = { data: [{ product_id: P, total_count: 30 }], error: null }; h.s.rows = [row]; h.s.stock = [{ variant_id: V, product_id: P, available: 2 }];
    await type("هودی"); await sleep(450);
    h.s.rpcDelay = 200;
    const more = [...el.querySelectorAll("button")].find((b) => b.textContent === "نمایش بیشتر") as HTMLButtonElement;
    await act(async () => more.click()); // page 2 in flight (200 ms)
    h.s.rpcDelay = 0; h.s.rpcResult = { data: [], error: null };
    await type("هودیی"); await sleep(600);
    expect(cards()).toHaveLength(0);
    expect(el.textContent).toContain("نتیجه‌ای پیدا نشد");
    const offs = rpcArgs().map((a) => a.p_offset);
    expect(offs[offs.length - 1]).toBe(0); // the new search starts from the first page
  });
  it("'load more' uses the filters of the DISPLAYED results, not text typed afterwards", async () => {
    h.s.rpcResult = { data: [{ product_id: P, total_count: 30 }], error: null }; h.s.rows = [row]; h.s.stock = [{ variant_id: V, product_id: P, available: 2 }];
    await type("هودی"); await sleep(450);
    await type("چیز دیگر"); // typed, debounce not fired yet
    const more = [...el.querySelectorAll("button")].find((b) => b.textContent === "نمایش بیشتر");
    expect(more).toBeUndefined(); // the list is replaced by the loading state while the new text is pending: no mixed pagination
  });
  it("a failed 'load more' keeps the results already shown and offers retry", async () => {
    h.s.rpcResult = { data: [{ product_id: P, total_count: 30 }], error: null }; h.s.rows = [row]; h.s.stock = [{ variant_id: V, product_id: P, available: 2 }];
    await type("هودی"); await sleep(450);
    h.s.rpcResult = { data: [], error: { message: "boom" } };
    const more = [...el.querySelectorAll("button")].find((b) => b.textContent === "نمایش بیشتر") as HTMLButtonElement;
    await act(async () => more.click()); await sleep(50);
    expect(cards()).toHaveLength(1);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain("جست‌وجو انجام نشد");
  });
  it("never requests an offset beyond the cap", async () => {
    h.s.rpcResult = { data: [{ product_id: P, total_count: 100000 }], error: null }; h.s.rows = [row]; h.s.stock = [{ variant_id: V, product_id: P, available: 2 }];
    await type("هودی"); await sleep(450);
    for (let i = 0; i < 3; i++) {
      const more = [...el.querySelectorAll("button")].find((b) => b.textContent === "نمایش بیشتر") as HTMLButtonElement | undefined;
      if (!more) break;
      await act(async () => more.click()); await sleep(20);
    }
    expect(Math.max(...rpcArgs().map((a) => a.p_offset as number))).toBeLessThanOrEqual(480);
  });
});
