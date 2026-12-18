// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const h = vi.hoisted(() => {
  const s = {
    configured: true,
    products: [] as unknown[],
    rpc: (() => ({ data: null, error: null })) as (fn: string, args: Record<string, unknown>) => { data?: unknown; error?: { message: string; code?: string } | null },
    rpcCalls: [] as [string, Record<string, unknown>][],
    selects: [] as string[],
    confirm: true,
  };
  const client = {
    rpc: async (fn: string, args: Record<string, unknown>) => { s.rpcCalls.push([fn, args]); await new Promise((r) => setTimeout(r, 5)); const r = s.rpc(fn, args); return { data: r.data ?? null, error: r.error ?? null }; },
    from: (t: string) => ({ select: () => { s.selects.push(t); const data = t === "products" ? s.products : t === "sellers" ? [{ id: "00000000-0000-4000-8000-000000000101", shop_name: "Real shop", status: "approved" }] : [{ id: "c1", slug: "hoodie", name_fa: "هودی" }]; const q = { order: () => q, then: (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => Promise.resolve({ data, error: null }).then(a, b) }; return q; } }),
    storage: { from: () => ({ upload: async () => ({ data: {}, error: null }), remove: async () => ({ data: [], error: null }), getPublicUrl: (p: string) => ({ data: { publicUrl: `https://x/${p}` } }) }) },
  };
  return { s, client };
});
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => h.s.configured, getSupabase: () => (h.s.configured ? h.client : null) }));

import AdminProductsPage from "./page";

const row = (over: Record<string, unknown> = {}) => ({
  id: U(501), seller_id: U(101), title: "Hoodie", title_fa: "هودی دیتابیس", description_fa: "", status: "active", tags: [], created_at: "2026-01-01",
  seller: { id: U(101), shop_name: "Real shop", status: "approved" }, category: { slug: "hoodie", name_fa: "هودی" }, product_images: [],
  product_variants: [{ id: U(9), size: "M", color: "Black", price: 8_900_000, compare_at_price: null, is_active: true, inventory: { quantity: 4, reserved: 1 } }], ...over,
});

let root: Root; let el: HTMLElement;
const tick = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const mount = async () => { act(() => root.render(createElement(AdminProductsPage))); await tick(); };
function type(node: Element | null, value: string) {
  if (!node) throw new Error("input not found");
  const proto = node instanceof HTMLSelectElement ? HTMLSelectElement.prototype : node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(node, value); node.dispatchEvent(new Event(node instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
}
const q = (sel: string) => el.querySelector(sel);
const btn = (text: string) => Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes(text)) as HTMLButtonElement;
const click = (b: HTMLElement) => act(() => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const fillForm = () => {
  type(q('input[placeholder="نام"]'), "محصول جدید");
  type(q('select[aria-label="فروشنده"]'), U(101));
  type(q('input[aria-label="سایز"]'), "M");
  type(q('input[aria-label="رنگ"]'), "Black");
  type(q('input[aria-label="قیمت"]'), "890000");
  type(q('input[aria-label="موجودی"]'), "5");
};

beforeEach(() => {
  localStorage.clear(); h.s.configured = true; h.s.products = [row()]; h.s.rpcCalls = []; h.s.selects = [];
  h.s.rpc = (_fn, a) => ({ data: { product_id: (a.p_product as { id?: string } | undefined)?.id ?? U(501), created: true, status: "draft", removed_image_paths: [] } });
  vi.stubGlobal("confirm", () => h.s.confirm);
  window.scrollTo = vi.fn() as never;
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); vi.unstubAllGlobals(); });

describe("admin products page (Supabase-backed)", () => {
  it("without Supabase it says so, performs no request and writes nothing to localStorage", async () => {
    h.s.configured = false;
    await mount();
    expect(el.querySelector('[role="alert"]')?.textContent).toMatch(/Supabase/);
    expect(q('input[placeholder="نام"]')).toBeNull();
    expect(h.s.selects).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it("lists the products that the database returned", async () => {
    await mount();
    expect(el.textContent).toContain("هودی دیتابیس");
    expect(el.textContent).toContain("Real shop");
    expect(h.s.selects).toContain("products");
  });

  it("create: the success message appears only after the database accepted the save; the list is re-read; localStorage stays empty", async () => {
    await mount();
    fillForm();
    const before = h.s.selects.filter((t) => t === "products").length;
    click(btn("افزودن محصول")); await tick();
    expect(h.s.rpcCalls).toHaveLength(1);
    expect(h.s.rpcCalls[0][0]).toBe("admin_save_product");
    expect(el.querySelector('[role="status"]')?.textContent).toMatch(/در دیتابیس ذخیره شد/);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(h.s.selects.filter((t) => t === "products").length).toBe(before + 1);
    expect(localStorage.length).toBe(0);
  });

  it("create fails in the database -> error is shown, NO success message, the form keeps the typed values, list not reloaded as 'saved'", async () => {
    h.s.rpc = () => ({ error: { message: "admin access required", code: "42501" } });
    await mount();
    fillForm();
    click(btn("افزودن محصول")); await tick();
    expect(el.querySelector('[role="alert"]')?.textContent).toMatch(/دسترسی ادمین/);
    expect(el.querySelector('[role="status"]')).toBeNull();
    expect((q('input[placeholder="نام"]') as HTMLInputElement).value).toBe("محصول جدید");
  });

  it("invalid data is rejected before any request", async () => {
    await mount();
    type(q('input[placeholder="نام"]'), "x");
    click(btn("افزودن محصول")); await tick();
    expect(h.s.rpcCalls).toHaveLength(0);
    expect(el.querySelector('[role="alert"]')?.textContent).toMatch(/نام محصول/);
  });

  it("a double click sends one request (no duplicate product)", async () => {
    await mount();
    fillForm();
    const b = btn("افزودن محصول");
    click(b); click(b); await tick();
    expect(h.s.rpcCalls).toHaveLength(1);
  });

  it("delete: archived result is explained; a refused delete shows the error and no success", async () => {
    h.s.rpc = () => ({ data: { result: "archived" } });
    await mount();
    click(btn("حذف")); await tick();
    expect(h.s.rpcCalls[0][0]).toBe("admin_delete_product");
    expect(el.querySelector('[role="status"]')?.textContent).toMatch(/بایگانی/);
    h.s.rpc = () => ({ error: { message: "سفارش پرداخت‌نشده‌ی فعال دارد", code: "23503" } });
    click(btn("حذف")); await tick();
    expect(el.querySelector('[role="alert"]')?.textContent).toMatch(/سفارش پرداخت‌نشده/);
    expect(el.querySelector('[role="status"]')).toBeNull();
  });

  it("edit loads the product into the form and saves with the same id", async () => {
    await mount();
    click(btn("ویرایش")); await tick();
    expect((q('input[placeholder="نام"]') as HTMLInputElement).value).toBe("هودی دیتابیس");
    click(btn("ذخیره‌ی تغییرات")); await tick();
    const p = (h.s.rpcCalls[0][1] as { p_product: { id: string; variants: { id: string }[] } }).p_product;
    expect(p.id).toBe(U(501));
    expect(p.variants[0].id).toBe(U(9));
  });

  it("committed save with a LOST response: the retry reuses the same product id, so exactly one product exists", async () => {
    const store = new Map<string, unknown>();
    let calls = 0;
    h.s.rpc = (_fn, a) => {
      const p = a.p_product as { id: string };
      const existed = store.has(p.id);
      store.set(p.id, p); // the database commits...
      calls++;
      if (calls === 1) return { error: { message: "TypeError: Failed to fetch" } }; // ...but the response never arrives
      return { data: { product_id: p.id, created: !existed, status: "draft", removed_image_paths: [] } };
    };
    h.s.products = [];
    await mount();
    fillForm();
    click(btn("افزودن محصول")); await tick();
    expect(el.querySelector('[role="alert"]')?.textContent).toMatch(/ارتباط|نامعلوم/);
    expect(el.querySelector('[role="status"]')).toBeNull();
    expect((q('input[placeholder="نام"]') as HTMLInputElement).value).toBe("محصول جدید"); // form kept for the retry
    click(btn("افزودن محصول")); await tick();
    expect(h.s.rpcCalls).toHaveLength(2);
    const ids = h.s.rpcCalls.map((c) => (c[1].p_product as { id: string }).id);
    expect(ids[0]).toBe(ids[1]);
    expect(store.size).toBe(1);
    expect(el.querySelector('[role="status"]')?.textContent).toMatch(/ذخیره شد/);
    // after confirmed success the next NEW product gets a different id
    fillForm();
    click(btn("افزودن محصول")); await tick();
    expect((h.s.rpcCalls[2][1].p_product as { id: string }).id).not.toBe(ids[0]);
    expect(store.size).toBe(2);
  });

  it("the pending id also survives a definite failure, and is dropped by 'clear form'", async () => {
    h.s.rpc = () => ({ error: { message: "قیمت نامعتبر", code: "22023" } });
    await mount();
    fillForm();
    click(btn("افزودن محصول")); await tick();
    click(btn("افزودن محصول")); await tick();
    const [a, b] = h.s.rpcCalls.map((c) => (c[1].p_product as { id: string }).id);
    expect(a).toBe(b);
    click(btn("پاک‌کردن فرم")); await tick();
    fillForm();
    click(btn("افزودن محصول")); await tick();
    expect((h.s.rpcCalls[2][1].p_product as { id: string }).id).not.toBe(a);
  });

  it.each(["pending_review", "rejected"])("editing a %s product and saving keeps its status", async (status) => {
    h.s.products = [row({ status })];
    await mount();
    click(btn("ویرایش")); await tick();
    expect((q('select[aria-label="وضعیت"]') as HTMLSelectElement).value).toBe(status);
    type(q("textarea"), "فقط توضیح عوض شد");
    click(btn("ذخیره‌ی تغییرات")); await tick();
    expect(h.s.rpcCalls).toHaveLength(1);
    expect((h.s.rpcCalls[0][1].p_product as { status: string }).status).toBe(status);
  });
});

