// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CartProvider, useCart, type CartItem } from "@/context/CartContext";
import { isOrderable, unavailableLabel } from "@/data/products";
import { MAX_LINE_QUANTITY, maxQuantityFor, sanitizeQuantity } from "./cart-rules";
import { parseIntLoose } from "./numbers";
import { MAX_PRICE_TOMAN, formatIrrAsToman, irr, irrToToman, parseIrr, sumMoney, toman, tomanToIrr } from "./money";
import { formatPrice } from "@/data/products";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Cart = ReturnType<typeof useCart>;
let cart: Cart;
let root: Root;
let el: HTMLElement;

function Probe() {
  cart = useCart();
  return null;
}
const item = (over: Partial<CartItem> = {}): CartItem => ({
  productId: "p1", nameFa: "x", price: 1000, image: "i", size: "M", color: "Black", quantity: 1, ...over,
});

beforeEach(() => {
  localStorage.clear();
  el = document.createElement("div");
  root = createRoot(el);
  act(() => root.render(createElement(CartProvider, null, createElement(Probe))));
});
afterEach(() => act(() => root.unmount()));

describe("cart quantity rules (every mutation path)", () => {
  it("clamps addItem and merged quantities to the maximum", () => {
    act(() => cart.addItem(item({ quantity: 999 })));
    expect(cart.items[0].quantity).toBe(MAX_LINE_QUANTITY);
    act(() => cart.addItem(item({ quantity: 5 })));
    expect(cart.items[0].quantity).toBe(MAX_LINE_QUANTITY);
  });
  it("ignores NaN, Infinity, negative and unsafe-price items; truncates fractions", () => {
    for (const bad of [NaN, Infinity, -Infinity, -3, 0]) act(() => cart.addItem(item({ quantity: bad })));
    act(() => cart.addItem(item({ productId: "p2", price: NaN })));
    act(() => cart.addItem(item({ productId: "p3", price: -5 })));
    act(() => cart.addItem(item({ productId: "p4", price: Number.MAX_SAFE_INTEGER + 2 })));
    expect(cart.items).toHaveLength(0);
    act(() => cart.addItem(item({ quantity: 2.9 })));
    expect(cart.items[0].quantity).toBe(2);
  });
  it("updateQuantity: clamps, removes on <=0, ignores non-finite", () => {
    act(() => cart.addItem(item({ quantity: 2 })));
    act(() => cart.updateQuantity("p1", "M", "Black", 1e9));
    expect(cart.items[0].quantity).toBe(MAX_LINE_QUANTITY);
    act(() => cart.updateQuantity("p1", "M", "Black", NaN));
    act(() => cart.updateQuantity("p1", "M", "Black", Infinity));
    expect(cart.items[0].quantity).toBe(MAX_LINE_QUANTITY);
    act(() => cart.updateQuantity("p1", "M", "Black", 4.7));
    expect(cart.items[0].quantity).toBe(4);
    act(() => cart.updateQuantity("p1", "M", "Black", -1));
    expect(cart.items).toHaveLength(0);
  });
  it("merging two lines through updateVariant stays within the maximum", () => {
    act(() => cart.addItem(item({ size: "M", quantity: 8 })));
    act(() => cart.addItem(item({ size: "L", quantity: 8 })));
    act(() => cart.updateVariant("p1", "L", "Black", { size: "M" }));
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].quantity).toBe(MAX_LINE_QUANTITY);
  });
  it("hydration repairs a hand-edited cart blob", () => {
    localStorage.setItem("setchi_cart", JSON.stringify([item({ quantity: 5000 }), item({ productId: "z", quantity: -2 }), item({ productId: "y", price: 1e300 })]));
    act(() => root.unmount()); // simulate a page reload: fresh provider reading the stored blob
    root = createRoot(el);
    act(() => root.render(createElement(CartProvider, null, createElement(Probe))));
    expect(cart.items.map((i) => [i.productId, i.quantity])).toEqual([["p1", MAX_LINE_QUANTITY]]);
  });
  it("no stale totalPrice is exposed any more", () => {
    expect("totalPrice" in cart).toBe(false);
  });
  it("stock caps the allowed quantity", () => {
    expect(maxQuantityFor(3)).toBe(3);
    expect(maxQuantityFor(500)).toBe(MAX_LINE_QUANTITY);
    expect(maxQuantityFor(0)).toBe(0);
    expect(maxQuantityFor(-4)).toBe(0);
    expect(maxQuantityFor(undefined)).toBe(MAX_LINE_QUANTITY);
    expect(maxQuantityFor(null)).toBe(MAX_LINE_QUANTITY);
    expect(maxQuantityFor(NaN)).toBe(0); // invalid stock fails closed
    expect(maxQuantityFor(-Infinity)).toBe(0);
    expect(maxQuantityFor(Infinity)).toBe(MAX_LINE_QUANTITY);
    expect(maxQuantityFor(2.9)).toBe(2);
    expect(maxQuantityFor("5" as unknown as number)).toBe(0);
    expect(sanitizeQuantity("3")).toBeNull();
  });
});

describe("stock-aware cart (addItem / updateQuantity / hydration agree)", () => {
  const remount = () => {
    act(() => root.unmount());
    root = createRoot(el);
    act(() => root.render(createElement(CartProvider, null, createElement(Probe))));
  };
  it("addItem is capped by known stock and by the global cap; untracked stock only by the cap", () => {
    act(() => cart.addItem(item({ stock: 3, quantity: 8 })));
    expect(cart.items[0].quantity).toBe(3);
    act(() => cart.addItem(item({ stock: 3, quantity: 2 }))); // merging cannot exceed stock either
    expect(cart.items[0].quantity).toBe(3);
    act(() => cart.addItem(item({ productId: "u", quantity: 50 }))); // untracked
    expect(cart.items.find((i) => i.productId === "u")!.quantity).toBe(MAX_LINE_QUANTITY);
    act(() => cart.addItem(item({ productId: "n", stock: null, quantity: 4 })));
    expect(cart.items.find((i) => i.productId === "n")!.quantity).toBe(4);
  });
  it.each([[0], [-3], [NaN], [-Infinity]])("addItem with stock %s adds nothing", (stock) => {
    act(() => cart.addItem(item({ stock })));
    expect(cart.items).toHaveLength(0);
  });
  it("a fresher stock figure on re-add lowers an existing line", () => {
    act(() => cart.addItem(item({ stock: 9, quantity: 6 })));
    act(() => cart.addItem(item({ stock: 2, quantity: 1 })));
    expect(cart.items[0]).toMatchObject({ quantity: 2, stock: 2 });
  });
  it("updateQuantity is capped by the line's stock; stock 1 allows exactly 1", () => {
    act(() => cart.addItem(item({ stock: 4, quantity: 1 })));
    act(() => cart.updateQuantity("p1", "M", "Black", 9));
    expect(cart.items[0].quantity).toBe(4);
    act(() => cart.addItem(item({ productId: "one", stock: 1 })));
    act(() => cart.updateQuantity("one", "M", "Black", 5));
    expect(cart.items.find((i) => i.productId === "one")!.quantity).toBe(1);
    act(() => cart.addItem(item({ productId: "free", quantity: 1 })));
    act(() => cart.updateQuantity("free", "M", "Black", 7));
    expect(cart.items.find((i) => i.productId === "free")!.quantity).toBe(7);
  });
  it("updateVariant merging respects the stock of the surviving line", () => {
    act(() => cart.addItem(item({ size: "M", stock: 3, quantity: 2 })));
    act(() => cart.addItem(item({ size: "L", stock: 3, quantity: 2 })));
    act(() => cart.updateVariant("p1", "L", "Black", { size: "M" }));
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].quantity).toBe(3);
  });
  it("hydration cannot restore impossible quantities or impossible lines", () => {
    localStorage.setItem("setchi_cart", JSON.stringify([
      item({ productId: "a", stock: 2, quantity: 9 }),
      item({ productId: "b", stock: 0, quantity: 1 }),
      item({ productId: "c", stock: -4, quantity: 1 }),
      item({ productId: "d", quantity: 9 }),
      item({ productId: "e", stock: null, quantity: 3 }),
      item({ productId: "f", stock: "5" as unknown as number, quantity: 1 }),
    ]));
    remount();
    expect(cart.items.map((i) => [i.productId, i.quantity])).toEqual([["a", 2], ["d", 9], ["e", 3]]);
  });
  it("legacy cart blobs without a stock field still load (untracked)", () => {
    const legacy: Partial<CartItem> = item({ quantity: 4 });
    delete legacy.stock;
    localStorage.setItem("setchi_cart", JSON.stringify([legacy]));
    remount();
    expect(cart.items[0].quantity).toBe(4);
  });
});

describe("stock contract", () => {
  const base = { status: "open" as const };
  it.each([
    [{ stock: 5 }, true],
    [{ stock: 1 }, true],
    [{ stock: 0 }, false],
    [{ stock: -1 }, false],
    [{ stock: NaN }, false],
    [{ stock: Infinity }, true],
    [{ stock: undefined }, true], // not tracked = unknown = orderable
    [{}, true],
    [{ stock: 5, inStock: false }, false],
    [{ stock: undefined, inStock: false }, false],
  ])("%j -> orderable %s", (p, expected) => expect(isOrderable({ ...base, ...p })).toBe(expected));
  it("draft/closed are never orderable and the label agrees", () => {
    expect(isOrderable({ status: "draft", stock: 5 })).toBe(false);
    expect(isOrderable({ status: "closed", stock: 5 })).toBe(false);
    expect(unavailableLabel({ status: "open", stock: -2, inStock: true } as never)).toBe("ناموجود");
  });
});

describe("money display and parsing", () => {
  it("formatPrice keeps working for numbers and now accepts bigint", () => {
    expect(formatPrice(1500)).toBe(formatPrice(BigInt(1500)));
    expect(formatPrice(1500)).toContain("تومان");
    expect(formatPrice(BigInt("9007199254740993"))).toContain("تومان"); // no precision loss for huge bigint
  });
  it("parseIrr accepts exact integers (number/bigint/string) and rejects everything else", () => {
    expect(parseIrr("15000")).toBe(15000);
    expect(parseIrr(BigInt(15000))).toBe(15000);
    for (const bad of ["1.5", "-1", "", "abc", "99999999999999999", 1.5, -1, NaN, Number.MAX_SAFE_INTEGER + 2]) expect(() => parseIrr(bad as never)).toThrow();
    expect(() => parseIrr(BigInt("9007199254740993"))).toThrow();
  });
  it("formatIrrAsToman converts once and never rounds a remainder away", () => {
    expect(formatIrrAsToman(15000)).toBe(formatPrice(1500));
    expect(formatIrrAsToman("15000")).toBe(formatPrice(1500));
    expect(formatIrrAsToman(15005)).not.toBe(formatPrice(1500));
  });
});

describe("numbers and money", () => {
  it("parseIntLoose: zero stays zero, no digits -> fallback, unsafe -> fallback", () => {
    expect(parseIntLoose("0")).toBe(0);
    expect(parseIntLoose("")).toBe(0);
    expect(parseIntLoose("abc", -1)).toBe(-1);
    expect(parseIntLoose("۱۲٬۵۰۰")).toBe(12500);
    expect(parseIntLoose("-5")).toBe(5); // sign is ignored by design: non-negative reader
    expect(parseIntLoose("12.7")).toBe(127); // separators are dropped by design
    expect(parseIntLoose("9".repeat(30), -1)).toBe(-1);
    expect(parseIntLoose("9007199254740993", -1)).toBe(-1);
  });
  it("toman <-> IRR converts exactly once and never rounds silently", () => {
    expect(tomanToIrr(toman(1500))).toBe(15000);
    expect(irrToToman(irr(15000))).toBe(1500);
    expect(() => irrToToman(irr(15005))).toThrow(/whole number/);
    expect(() => toman(-1)).toThrow();
    expect(() => toman(1.5)).toThrow();
    expect(() => toman(NaN)).toThrow();
    expect(() => tomanToIrr(toman(Number.MAX_SAFE_INTEGER))).toThrow(); // x10 would leave the safe range
    expect(irrToToman(tomanToIrr(toman(MAX_PRICE_TOMAN)))).toBe(MAX_PRICE_TOMAN);
  });
  it("sumMoney throws on overflow instead of losing precision", () => {
    expect(sumMoney([1, 2, 3])).toBe(6);
    expect(() => sumMoney([Number.MAX_SAFE_INTEGER, 1])).toThrow(/safe integer/);
    expect(() => sumMoney([1, NaN])).toThrow();
  });
  it("the maximum catalog price times the maximum quantity times many lines stays safe", () => {
    const line = MAX_PRICE_TOMAN * MAX_LINE_QUANTITY * 10; // in IRR
    expect(Number.isSafeInteger(line * 1000)).toBe(true);
  });
});
