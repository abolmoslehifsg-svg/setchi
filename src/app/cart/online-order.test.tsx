// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const V = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PRODUCT = V(1), VAR_M = V(100), VAR_L = V(101);

const h = vi.hoisted(() => {
  type L = (e: string, s: unknown) => void;
  const s = {
    session: null as null | { access_token: string; user: { id: string; email: string; user_metadata: Record<string, unknown> } },
    listeners: new Set<L>(),
    catalog: [] as unknown[],
    catalogError: null as null | Error,
    rpcCalls: [] as { fn: string; args: Record<string, unknown> }[],
    rpcReply: [] as (() => { data?: unknown; error?: { message: string; code?: string } | null } | Promise<never>)[],
    orderRow: { status: "pending_payment", expires_at: "2030-01-01T00:00:00Z", grand_total: 17_800_000 } as unknown,
    catalogRequests: 0,
    ordersReads: 0,
    ordersFail: 0, // the next N reads of `orders` fail like a dropped connection
    stock: {} as Record<string, number>, // storefront_stock.available per variant uuid
    tables: [] as string[],
  };
  // The signed-in cart is also stored in the account (cart_items / replace_my_cart). This harness is about ordering, so the
  // account cart is modelled as always empty and kept out of the order-related bookkeeping (tables / rpcCalls) below.
  const from = (table: string) => ({
    select: () => {
      if (table === "cart_items") return { then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(res, rej) };
      s.tables.push(table);
      const q: Record<string, unknown> = {
        eq: () => q,
        order: () => q,
        maybeSingle: async () => {
          if (table === "orders") {
            s.ordersReads++;
            if (s.ordersFail > 0) { s.ordersFail--; return { data: null, error: { message: "Failed to fetch" } }; }
            return { data: s.orderRow, error: null };
          }
          return { data: table === "profiles" ? { display_name: "علی رضایی" } : null, error: null };
        },
        then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => {
          if (table === "storefront_stock") {
            return Promise.resolve({ data: Object.entries(s.stock).map(([variant_id, available]) => ({ variant_id, product_id: "x", available })), error: null }).then(res, rej);
          }
          s.catalogRequests++;
          return (s.catalogError ? Promise.reject(s.catalogError) : Promise.resolve({ data: s.catalog, error: null })).then(res, rej);
        },
      };
      return q;
    },
  });
  const client = {
    auth: {
      getSession: async () => ({ data: { session: s.session } }),
      getUser: async () => ({ data: { user: s.session?.user ?? null }, error: s.session ? null : { message: "no session" } }),
      onAuthStateChange: (cb: L) => { s.listeners.add(cb); return { data: { subscription: { unsubscribe: () => s.listeners.delete(cb) } } }; },
    },
    from,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (fn === "replace_my_cart") return { data: 0, error: null };
      s.rpcCalls.push({ fn, args });
      const next = s.rpcReply.shift();
      if (!next) throw new Error("no rpc reply queued");
      return next();
    },
  };
  return { s, client };
});
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => true, getSupabase: () => h.client }));
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown } & Record<string, unknown>) => createElement("a", { href: p.href }, p.children as never) }));
vi.mock("@/components/SafeImage", () => ({ default: () => null }));

import CartPage from "./page";
import { CartProvider } from "@/context/CartContext";
import { ORDER_RETRY } from "@/lib/marketplace/orders-client";

const user = { id: "00000000-0000-4000-8000-0000000000a1", email: "ali@example.com", user_metadata: {} };
/** sets what the storefront_stock view reports for a variant; `inventory` in fixtures is only shorthand for that */
const variant = (id: string, size: string, over: Record<string, unknown> = {}) => {
  const { inventory, ...rest } = over as { inventory?: { quantity: number; reserved: number } };
  h.s.stock[id] = inventory ? Math.max(0, inventory.quantity - inventory.reserved) : 4;
  return { id, sku: id, size, color: "Black", price: 8_900_000, is_active: true, ...rest };
};
const catalogRow = (variants: unknown[]) => ({
  id: PRODUCT, title: "Tee", title_fa: "تی‌شرت", description: "", description_fa: "", tags: [], status: "active",
  category: { slug: "hoodie", name_fa: "هودی" }, sellers: { id: V(9), shop_name: "S", slug: "s", status: "approved" }, product_images: [], product_variants: variants,
});
const cartLine = (over: Record<string, unknown> = {}) => ({ productId: PRODUCT, nameFa: "تی‌شرت", price: 1, image: "i", size: "M", color: "Black", quantity: 2, stock: 4, variantId: VAR_M, ...over });
const ok = (code = "ST-ABC123") => () => ({ data: [{ order_id: V(500), order_code: code, subtotal: 17_800_000, shipping_total: 500_000, grand_total: 18_300_000 }], error: null });

let root: Root; let el: HTMLElement;
const tick = (ms = 10) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
async function mount(cart: unknown[] = [cartLine()]) {
  localStorage.setItem("setchi_cart", JSON.stringify(cart));
  act(() => root.render(createElement(CartProvider, null, createElement(CartPage))));
  await tick(); await tick();
}
function type(id: string, value: string) {
  const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`);
  if (!input) return; // e.g. the city field only exists while online ordering is offered
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
function fillForm(over: Partial<Record<"name" | "phone" | "address" | "city", string>> = {}) {
  type("cart-name", over.name ?? "علی رضایی"); type("cart-phone", over.phone ?? "09123456780");
  type("cart-address", over.address ?? "تهران، خیابان آزادی، پلاک ۱"); type("cart-city", over.city ?? "تهران");
}
const orderButton = () => [...el.querySelectorAll("button")].find((b) => /ثبت سفارش آنلاین|در حال ثبت/.test(b.textContent ?? "")) as HTMLButtonElement | undefined;
const clickOrder = async () => { await act(async () => { orderButton()!.click(); await new Promise((r) => setTimeout(r, 15)); }); };

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  h.s.stock = {}; h.s.tables = []; h.s.ordersFail = 0; ORDER_RETRY.delayMs = 0;
  Object.assign(h.s, { session: { access_token: "t", user }, catalog: [catalogRow([variant(VAR_M, "M"), variant(VAR_L, "L")])], catalogError: null, rpcCalls: [], rpcReply: [], catalogRequests: 0, ordersReads: 0, ordersFail: 0,
    orderRow: { status: "pending_payment", expires_at: "2030-01-01T00:00:00Z", grand_total: 18_300_000 } });
  h.s.listeners.clear();
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("customer without a valid login", () => {
  it("online ordering is blocked: the button is disabled, a login link is offered, and no order request is made", async () => {
    h.s.session = null;
    await mount(); fillForm();
    expect(orderButton()!.disabled).toBe(true);
    expect(el.querySelector('a[href^="/auth/login/"]')).toBeTruthy();
    await clickOrder();
    expect(h.s.rpcCalls).toHaveLength(0);
  });
  it("a session that expires between render and click is rejected by the server-validated check (getUser)", async () => {
    await mount(); fillForm();
    h.s.session = null; // token revoked after the page rendered; the hook has not been told yet
    await clickOrder();
    expect(h.s.rpcCalls).toHaveLength(0);
    expect(el.textContent).toMatch(/وارد حساب شو/);
  });
});

describe("successful online order (valid login)", () => {
  it("sends real variant uuids + quantities only; shows the SERVER total, the order code, the status read from `orders`, and no fake payment", async () => {
    h.s.rpcReply.push(ok());
    await mount([cartLine({ price: 1 })]); // tampered client price in storage must not matter
    fillForm();
    expect(el.querySelector<HTMLInputElement>("#cart-name")!.value).toBe("علی رضایی");
    await clickOrder();
    expect(h.s.rpcCalls).toHaveLength(1);
    const a = h.s.rpcCalls[0];
    expect(a.fn).toBe("create_order");
    expect(a.args.p_items).toEqual([{ variant_id: VAR_M, quantity: 2 }]);
    expect(JSON.stringify(a.args)).not.toMatch(/price|total|"1"/i);
    expect((a.args.p_address as { phone: string }).phone).toBe("09123456780");
    expect(typeof a.args.p_idempotency_key).toBe("string");
    expect(el.textContent).toContain("ST-ABC123");
    expect(el.textContent).toContain("در انتظار پرداخت");
    expect(h.s.ordersReads).toBe(1);
    expect(el.textContent).toContain("پرداخت هنوز انجام نشده"); // honest: no gateway, nothing was paid
    expect(el.textContent).not.toMatch(/پرداخت موفق|پرداخت شد/);
    expect(localStorage.getItem("setchi_cart")).toBe("[]"); // cart emptied only after a confirmed server success
  });
  it("totals shown come from the database response (IRR -> toman once), not from the cart", async () => {
    h.s.rpcReply.push(ok());
    await mount(); fillForm(); await clickOrder();
    // 18_300_000 IRR = 1,830,000 toman; subtotal 1,780,000; shipping 50,000
    const fa = (n: number) => new Intl.NumberFormat("fa-IR").format(n);
    expect(el.textContent).toContain(fa(1_830_000));
    expect(el.textContent).toContain(fa(1_780_000));
  });
  it("the line is ordered with the CURRENT database variant id even if the stored one is stale", async () => {
    h.s.rpcReply.push(ok());
    await mount([cartLine({ variantId: V(999) })]); fillForm(); await clickOrder();
    expect(h.s.rpcCalls[0].args.p_items).toEqual([{ variant_id: VAR_M, quantity: 2 }]);
  });
});

describe("double click / retry / idempotency", () => {
  it("repeated clicks while a request is running create one request", async () => {
    let release!: () => void;
    h.s.rpcReply.push(() => new Promise((r) => { release = () => r(ok()() as never); }) as never);
    await mount(); fillForm();
    await act(async () => { orderButton()!.click(); orderButton()!.click(); orderButton()!.click(); await new Promise((r) => setTimeout(r, 5)); });
    expect(h.s.rpcCalls).toHaveLength(1);
    expect(orderButton()!.disabled).toBe(true);
    await act(async () => { release(); await new Promise((r) => setTimeout(r, 15)); });
    expect(el.textContent).toContain("ST-ABC123");
  });
  it("a retry after a network failure re-sends the SAME idempotency key; a changed cart gets a NEW key", async () => {
    h.s.rpcReply.push(() => { throw new TypeError("Failed to fetch"); }, ok(), ok("ST-ZZZ999"));
    await mount(); fillForm();
    await clickOrder();
    expect(el.textContent).toMatch(/ارتباط|دوباره/);
    expect(el.querySelector('[role="alert"]')).toBeTruthy();
    await clickOrder();
    const [first, second] = h.s.rpcCalls.map((c) => c.args.p_idempotency_key);
    expect(second).toBe(first);
    expect(el.textContent).toContain("ST-ABC123");
    // a different cart (quantity changed) -> a different key
    h.s.rpcCalls.length = 0; sessionStorage.setItem("probe", "1");
    act(() => root.unmount()); root = createRoot(el);
    await mount([cartLine({ quantity: 3 })]); fillForm(); await clickOrder();
    expect(h.s.rpcCalls[0].args.p_idempotency_key).not.toBe(first);
  });
});

describe("server-side errors", () => {
  it("insufficient stock -> stock message, nothing cleared, the catalog is re-read to show real stock", async () => {
    h.s.rpcReply.push(() => ({ error: { message: "insufficient stock", code: "P0001" } }));
    await mount(); fillForm();
    const before = h.s.catalogRequests;
    await clickOrder();
    expect(el.textContent).toContain("موجودی یکی از کالاها کافی نیست");
    expect(localStorage.getItem("setchi_cart")).toContain(VAR_M);
    expect(h.s.catalogRequests).toBeGreaterThan(before);
  });
  it("auth error from the server -> asks to log in; validation error -> form message; conflict -> message and a fresh key next time", async () => {
    h.s.rpcReply.push(() => ({ error: { message: "not authenticated", code: "28000" } }));
    await mount(); fillForm(); await clickOrder();
    expect(el.textContent).toContain("وارد حساب شو");
    h.s.rpcReply.push(() => ({ error: { message: "invalid address", code: "22023" } }));
    await clickOrder();
    expect(el.textContent).toContain("فرم را بررسی کن");
    h.s.rpcReply.push(() => ({ error: { message: "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD", code: "P0409" } }));
    const k1 = h.s.rpcCalls.at(-1)!.args.p_idempotency_key;
    await clickOrder();
    expect(el.textContent).toContain("تداخل");
    h.s.rpcReply.push(ok());
    await clickOrder();
    expect(h.s.rpcCalls.at(-1)!.args.p_idempotency_key).not.toBe(k1);
  });
  it("an invalid mobile number is stopped on the client before any request", async () => {
    await mount(); fillForm({ phone: "123" }); await clickOrder();
    expect(h.s.rpcCalls).toHaveLength(0);
    expect(el.textContent).toContain("موبایل معتبر");
  });
});

describe("what can be ordered online", () => {
  it("old local-catalog lines (id p1, no database product) can never be ordered online and are explained", async () => {
    await mount([{ productId: "p1", nameFa: "تی‌شرت باکسی", price: 890000, image: "i", size: "M", color: "Black", quantity: 1 }]);
    expect(orderButton()).toBeUndefined();
    expect(el.textContent).toContain("کاتالوگ آزمایشی");
    expect(h.s.rpcCalls).toHaveLength(0);
  });
  it("a mixed cart (one database line + one local line) is not orderable online either", async () => {
    await mount([cartLine(), { productId: "p1", nameFa: "x", price: 1000, image: "i", size: "M", color: "Black", quantity: 1 }]);
    expect(orderButton()).toBeUndefined();
  });
  it("a variant deactivated after it was added is flagged and blocks ordering", async () => {
    h.s.catalog = [catalogRow([variant(VAR_M, "M", { is_active: false }), variant(VAR_L, "L")])];
    await mount(); fillForm();
    expect(orderButton()).toBeUndefined();
    expect(el.textContent).toMatch(/دیگر موجود نیست|قابل سفارش نیست/);
    expect(h.s.rpcCalls).toHaveLength(0);
  });
  it("stock dropped below the quantity in the cart: flagged with the real maximum, ordering blocked until fixed", async () => {
    h.s.catalog = [catalogRow([variant(VAR_M, "M", { inventory: { quantity: 5, reserved: 4 } })])]; // 1 sellable
    await mount([cartLine({ quantity: 3, stock: 10 })]); fillForm();
    expect(el.textContent).toContain("حداکثر 1");
    expect(orderButton()).toBeUndefined(); // not offered until the quantity is fixed
    expect(h.s.rpcCalls).toHaveLength(0);
  });
  it("zero stock: the line is not orderable", async () => {
    h.s.catalog = [catalogRow([variant(VAR_M, "M", { inventory: { quantity: 2, reserved: 2 } })])];
    await mount(); fillForm();
    expect(el.textContent).toContain("فعلاً قابل سفارش نیست");
    expect(orderButton()).toBeUndefined();
  });
  it("the price shown is the database variant price (toman), not the stale price stored in the cart", async () => {
    await mount([cartLine({ price: 1 })]);
    expect(el.textContent).toContain(new Intl.NumberFormat("fa-IR").format(890_000));
  });
  it("database unreachable: error with retry, no online button, no local data", async () => {
    h.s.catalogError = new TypeError("Failed to fetch");
    await mount();
    expect(el.textContent).toMatch(/ارتباط با سرور/);
    expect(orderButton()).toBeUndefined();
  });
});

describe("checkout recovery (order created, but its status could not be read back)", () => {
  const retryButton = () => [...el.querySelectorAll("button")].find((b) => /بررسی دوباره/.test(b.textContent ?? "")) as HTMLButtonElement | undefined;

  it("network failure while reading the status: cart AND idempotency key are kept, the code is shown with a warning and the recovery record is stored", async () => {
    h.s.rpcReply.push(ok());
    h.s.ordersFail = 99;
    await mount(); fillForm(); await clickOrder();
    expect(el.textContent).toContain("ST-ABC123");
    expect(el.textContent).toContain("هنوز از سرور خوانده نشد");
    expect(el.textContent).not.toContain("در انتظار پرداخت</b>");
    expect(localStorage.getItem("setchi_cart")).toContain(VAR_M); // NOT cleared
    expect(sessionStorage.getItem("setchi_order_attempt_v1")).toBeTruthy(); // key NOT cleared
    const rec = JSON.parse(localStorage.getItem("setchi_last_order_v1")!);
    expect(rec).toMatchObject({ orderId: V(500), code: "ST-ABC123", totalIrr: 18_300_000, verified: false });
    expect(h.s.ordersReads).toBe(3); // bounded retries
  });

  it("'retry' after the network is back reads the real status, then (and only then) clears cart and key", async () => {
    h.s.rpcReply.push(ok());
    h.s.ordersFail = 99;
    await mount(); fillForm(); await clickOrder();
    h.s.ordersFail = 0;
    await act(async () => { retryButton()!.click(); await new Promise((r) => setTimeout(r, 15)); });
    expect(el.textContent).not.toContain("هنوز از سرور خوانده نشد");
    expect(el.textContent).toContain("در انتظار پرداخت");
    expect(localStorage.getItem("setchi_cart")).toBe("[]");
    expect(sessionStorage.getItem("setchi_order_attempt_v1")).toBeNull();
    expect(JSON.parse(localStorage.getItem("setchi_last_order_v1")!).verified).toBe(true);
  });

  it("a refresh after the failed read re-reads the order from the stored record (no second create_order) and restores the confirmation", async () => {
    h.s.rpcReply.push(ok());
    h.s.ordersFail = 99;
    await mount(); fillForm(); await clickOrder();
    act(() => root.unmount()); root = createRoot(el);
    h.s.ordersFail = 0; h.s.rpcCalls.length = 0;
    await mount(JSON.parse(localStorage.getItem("setchi_cart")!));
    await tick(); await tick();
    expect(h.s.rpcCalls).toHaveLength(0);
    expect(el.textContent).toContain("ST-ABC123");
    expect(el.textContent).toContain("در انتظار پرداخت");
    expect(localStorage.getItem("setchi_cart")).toBe("[]");
  });

  it("re-submitting while the status is still unknown returns the SAME order (same idempotency key), never a second one", async () => {
    h.s.rpcReply.push(ok(), ok());
    h.s.ordersFail = 99;
    await mount(); fillForm(); await clickOrder();
    const key1 = h.s.rpcCalls[0].args.p_idempotency_key;
    act(() => root.unmount()); root = createRoot(el);
    h.s.ordersFail = 0; localStorage.removeItem("setchi_last_order_v1"); // simulate losing the recovery record: only cart + key remain
    await mount(JSON.parse(localStorage.getItem("setchi_cart")!)); fillForm(); await clickOrder();
    expect(h.s.rpcCalls[1].args.p_idempotency_key).toBe(key1);
    expect(el.textContent).toContain("ST-ABC123");
  });

  it("an empty cart offers a lookup by order code; unknown codes say so, network errors do not claim 'not found'", async () => {
    await mount([]);
    const input = el.querySelector<HTMLInputElement>('input[aria-label="کد سفارش"]')!;
    const set = (v: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, v); input.dispatchEvent(new Event("input", { bubbles: true })); });
    const submit = async () => { await act(async () => { el.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 15)); }); };
    set("st-abc123"); h.s.ordersFail = 1; await submit();
    expect(el.textContent).toContain("ارتباط با سرور برقرار نشد");
    expect(el.textContent).not.toContain("پیدا نشد");
    h.s.orderRow = null; await submit();
    expect(el.textContent).toContain("پیدا نشد");
    h.s.orderRow = { id: V(500), order_code: "ST-ABC123", status: "paid", expires_at: null, grand_total: 18_300_000, subtotal: 17_800_000, shipping_total: 500_000 };
    await submit();
    expect(el.textContent).toContain("ST-ABC123");
    expect(el.textContent).toContain("paid");
  });
});
