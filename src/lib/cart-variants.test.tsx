// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CartProvider, useCart, type CartItem } from "@/context/CartContext";
import { OrderPanel } from "@/components/OrderPanel";
import { mapCatalogRows } from "@/lib/marketplace/catalog-client";
import { products as seed, type LiveProduct } from "@/data/products";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const V = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const dbProduct = (): LiveProduct => {
  const rows = [{
    id: V(1), title: "T", title_fa: "تی‌شرت", description: "", description_fa: "", tags: [], status: "active", category: { slug: "hoodie", name_fa: "هودی" },
    sellers: { id: V(9), shop_name: "S", slug: "s", status: "approved" }, product_images: [],
    product_variants: [
      { id: V(11), sku: "M", size: "M", color: "Black", price: 8_900_000, is_active: true },
      { id: V(12), sku: "L", size: "L", color: "Black", price: 9_900_000, is_active: true },
      { id: V(13), sku: "ML", size: "M", color: "Red", price: 8_900_000, is_active: true },
    ],
  }];
  // what the storefront_stock view returns: V(11) 3 sellable, V(12) sold out (0), V(13) 9
  return mapCatalogRows(rows, [{ variant_id: V(11), available: 3 }, { variant_id: V(12), available: 0 }, { variant_id: V(13), available: 9 }]).products[0];
};

let root: Root; let el: HTMLElement;
let cart: ReturnType<typeof useCart>;
function Probe() { cart = useCart(); return null; }
const mount = (...children: unknown[]) => act(() => root.render(createElement(CartProvider, null, createElement(Probe), ...(children as never[]))));
const buttons = () => [...el.querySelectorAll("button")];
const addBtn = () => buttons().find((b) => /افزودن/.test(b.textContent ?? "")) as HTMLButtonElement;

beforeEach(() => { localStorage.clear(); el = document.createElement("div"); root = createRoot(el); });
afterEach(() => act(() => root.unmount()));

describe("choosing size/colour puts the real variant uuid in the cart", () => {
  it("passes variantId, the VARIANT's price (toman) and the variant's stock to the cart", () => {
    const product = dbProduct();
    mount(createElement(OrderPanel, { source: { kind: "product", id: product.id, title: "x" }, single: true, requireSelection: true, selectedSize: "M", selectedColor: "Black", items: [{ product, quantity: 1 }] }));
    act(() => addBtn().click());
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]).toMatchObject({ productId: V(1), variantId: V(11), size: "M", color: "Black", price: 890_000, stock: 3 });
  });
  it("a different colour is a different variant uuid", () => {
    const product = dbProduct();
    mount(createElement(OrderPanel, { source: { kind: "product", id: product.id, title: "x" }, single: true, requireSelection: true, selectedSize: "M", selectedColor: "Red", items: [{ product, quantity: 1 }] }));
    act(() => addBtn().click());
    expect(cart.items[0].variantId).toBe(V(13));
  });
  it("a sold-out combination cannot be added", () => {
    const product = dbProduct();
    mount(createElement(OrderPanel, { source: { kind: "product", id: product.id, title: "x" }, single: true, requireSelection: true, selectedSize: "L", selectedColor: "Black", items: [{ product, quantity: 1 }] }));
    expect(addBtn().disabled).toBe(true);
    act(() => addBtn().click());
    expect(cart.items).toHaveLength(0);
  });
  it("an incomplete selection (colour missing) cannot be added", () => {
    const product = dbProduct();
    mount(createElement(OrderPanel, { source: { kind: "product", id: product.id, title: "x" }, single: true, requireSelection: true, selectedSize: "M", items: [{ product, quantity: 1 }] }));
    expect(addBtn().disabled).toBe(true);
  });
  it("the selected variant's stock is the quantity limit (adding more than 3 sellable keeps 3)", () => {
    const product = dbProduct();
    mount(createElement(OrderPanel, { source: { kind: "product", id: product.id, title: "x" }, single: true, requireSelection: true, selectedSize: "M", selectedColor: "Black", items: [{ product, quantity: 5 }] }));
    act(() => addBtn().click());
    expect(cart.items[0].quantity).toBe(3);
    act(() => addBtn().click());
    expect(cart.items[0].quantity).toBe(3);
    act(() => cart.updateQuantity(V(1), "M", "Black", 9));
    expect(cart.items[0].quantity).toBe(3);
  });
  it("a local (demo) product keeps working and gets NO variantId, so it can not be ordered online", () => {
    const product = seed[0];
    mount(createElement(OrderPanel, { source: { kind: "product", id: product.id, title: "x" }, single: true, requireSelection: true, selectedSize: "M", selectedColor: "Black", items: [{ product, quantity: 1 }] }));
    act(() => addBtn().click());
    expect(cart.items[0].productId).toBe("p1");
    expect(cart.items[0].variantId).toBeUndefined();
  });
});

const line = (over: Partial<CartItem> = {}): CartItem => ({ productId: V(1), nameFa: "x", price: 890_000, image: "i", size: "M", color: "Black", quantity: 2, stock: 3, variantId: V(11), ...over });

describe("variantId through edit and restore", () => {
  it("restores variantId and stock from storage", () => {
    localStorage.setItem("setchi_cart", JSON.stringify([line()]));
    mount();
    expect(cart.items[0]).toMatchObject({ variantId: V(11), stock: 3, quantity: 2 });
  });
  it("restoring clamps to the stored stock; a line whose stock became 0 is not restored", () => {
    localStorage.setItem("setchi_cart", JSON.stringify([line({ quantity: 9 }), line({ size: "L", variantId: V(12), stock: 0 })]));
    mount();
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].quantity).toBe(3);
  });
  it("a corrupted variantId (not a string) drops that line instead of crashing", () => {
    localStorage.setItem("setchi_cart", JSON.stringify([line({ variantId: 12345 as unknown as string }), line({ size: "L", variantId: V(12) })]));
    mount();
    expect(cart.items.map((i) => i.size)).toEqual(["L"]);
  });
  it("changing size/colour WITH the resolved database variant moves the uuid, stock and price", () => {
    mount(); act(() => cart.addItem(line()));
    act(() => cart.updateVariant(V(1), "M", "Black", { color: "Red" }, { variantId: V(13), stock: 9, price: 890_000 }));
    expect(cart.items[0]).toMatchObject({ color: "Red", variantId: V(13), stock: 9 });
  });
  it("changing size/colour WITHOUT a resolved variant drops the stale uuid (it must never be ordered for the new combination)", () => {
    mount(); act(() => cart.addItem(line()));
    act(() => cart.updateVariant(V(1), "M", "Black", { color: "Red" }));
    expect(cart.items[0].color).toBe("Red");
    expect(cart.items[0].variantId).toBeUndefined();
  });
  it("merging into an existing line keeps that line's own variantId", () => {
    mount(); act(() => cart.addItem(line())); act(() => cart.addItem(line({ color: "Red", variantId: V(13), stock: 9 })));
    act(() => cart.updateVariant(V(1), "M", "Black", { color: "Red" }, { variantId: V(13), stock: 9 }));
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].variantId).toBe(V(13));
    expect(cart.items[0].quantity).toBe(4);
  });
});
