"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import type { OrderSource } from "@/lib/order";
import { readList, writeJson } from "@/lib/storage";
import { maxQuantityFor, sanitizeQuantity } from "@/lib/cart-rules";
import { MAX_PRICE_TOMAN } from "@/lib/money";

export interface CartItem {
  productId: string;
  nameFa: string;
  price: number;
  image: string;
  size: string;
  color: string;
  quantity: number;
  /**
   * Stock known when the line was added: undefined/null = not tracked. A usability snapshot only —
   * the cart page re-checks the live catalog and the database stays authoritative at order time.
   */
  stock?: number | null;
  /** product_variants.id (uuid) when the product comes from the marketplace database; enables online ordering */
  variantId?: string;
  source?: OrderSource;
}

interface CartContextType {
  items: CartItem[];
  addItem: (item: CartItem) => void;
  removeItem: (productId: string, size: string, color: string) => void;
  updateQuantity: (productId: string, size: string, color: string, quantity: number) => void;
  updateVariant: (
    productId: string,
    oldSize: string,
    oldColor: string,
    next: { size?: string; color?: string },
    /**
     * What the new size/colour resolves to in the live database catalog. Without it a stored `variantId`
     * is dropped (it belonged to the OLD combination and must never be ordered for the new one).
     */
    resolved?: { variantId?: string; stock?: number | null; price?: number }
  ) => void;
  clearCart: () => void;
  totalItems: number;
}

const CartContext = createContext<CartContextType | null>(null);
const STORAGE_KEY = "setchi_cart";

const validPrice = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= MAX_PRICE_TOMAN;

/** Guards against a corrupted / hand-edited cart blob crashing the whole app. */
function isValidCartItem(i: Partial<CartItem> | null): i is CartItem {
  return (
    !!i &&
    typeof i.productId === "string" &&
    typeof i.nameFa === "string" &&
    typeof i.size === "string" &&
    typeof i.color === "string" &&
    validPrice(i.price) &&
    typeof i.quantity === "number" &&
    Number.isFinite(i.quantity) &&
    i.quantity > 0 &&
    (i.stock === undefined || i.stock === null || typeof i.stock === "number") &&
    (i.variantId === undefined || typeof i.variantId === "string")
  );
}

/**
 * Every stored/merged quantity goes through here: a whole number in 1..min(MAX_LINE_QUANTITY, stock).
 * Returns 0 when the line can not exist at all (tracked stock is 0, negative or invalid).
 */
const clampQty = (q: number, stock?: number | null) => {
  const max = maxQuantityFor(stock);
  if (max < 1) return 0;
  return Math.max(1, sanitizeQuantity(q, max) ?? 1);
};

const sameLine = (a: CartItem, productId: string, size: string, color: string) =>
  a.productId === productId && a.size === size && a.color === color;

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setItems(
      readList<CartItem>(STORAGE_KEY)
        .filter(isValidCartItem)
        .map((i) => ({ ...i, quantity: clampQty(i.quantity, i.stock) }))
        .filter((i) => i.quantity > 0) // impossible lines (no stock) are not restored
    );
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) writeJson(STORAGE_KEY, items);
  }, [items, hydrated]);

  const addItem = (raw: CartItem) => {
    if (!isValidCartItem(raw)) return; // NaN / negative / fractional-only / unsafe values never enter the cart
    if (clampQty(raw.quantity, raw.stock) === 0) return; // no stock: nothing can be added
    setItems((prev) => {
      if (prev.some((i) => sameLine(i, raw.productId, raw.size, raw.color))) {
        return prev.map((i) => {
          if (!sameLine(i, raw.productId, raw.size, raw.color)) return i;
          const stock = raw.stock !== undefined ? raw.stock : i.stock; // the freshest known stock wins
          const quantity = clampQty(i.quantity + clampQty(raw.quantity, stock), stock);
          return { ...i, stock, quantity: quantity || i.quantity };
        });
      }
      return [...prev, { ...raw, quantity: clampQty(raw.quantity, raw.stock) }];
    });
  };

  const removeItem = (productId: string, size: string, color: string) => {
    setItems((prev) => prev.filter((i) => !sameLine(i, productId, size, color)));
  };

  const updateQuantity = (
    productId: string,
    size: string,
    color: string,
    quantity: number
  ) => {
    const q = sanitizeQuantity(quantity);
    if (q === null) return; // NaN / Infinity / non-number: ignore the request
    if (q <= 0) {
      removeItem(productId, size, color);
      return;
    }
    setItems((prev) =>
      prev.flatMap((i) => {
        if (!sameLine(i, productId, size, color)) return [i];
        const fitted = clampQty(q, i.stock); // global cap AND known stock
        return fitted > 0 ? [{ ...i, quantity: fitted }] : [];
      })
    );
  };

  const updateVariant = (
    productId: string,
    oldSize: string,
    oldColor: string,
    next: { size?: string; color?: string },
    resolved?: { variantId?: string; stock?: number | null; price?: number }
  ) => {
    setItems((prev) => {
      const idx = prev.findIndex((i) => sameLine(i, productId, oldSize, oldColor));
      if (idx < 0) return prev;
      const cur = prev[idx];
      const size = next.size ?? cur.size;
      const color = next.color ?? cur.color;
      if (size === cur.size && color === cur.color) return prev;

      const rest = prev.filter((_, i) => i !== idx);
      const collision = rest.findIndex((i) => sameLine(i, productId, size, color));
      if (collision >= 0) {
        return rest.map((i, j) =>
          j === collision ? { ...i, quantity: clampQty(i.quantity + cur.quantity, i.stock) || i.quantity } : i
        );
      }
      const moved: CartItem = { ...cur, size, color, variantId: resolved?.variantId };
      if (resolved && resolved.stock !== undefined) moved.stock = resolved.stock;
      if (resolved?.price !== undefined && validPrice(resolved.price)) moved.price = resolved.price;
      if (moved.variantId === undefined) delete moved.variantId;
      return [...rest, { ...moved, quantity: clampQty(moved.quantity, moved.stock) || moved.quantity }];
    });
  };

  const clearCart = () => setItems([]);

  const totalItems = items.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        addItem,
        removeItem,
        updateQuantity,
        updateVariant,
        clearCart,
        totalItems,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
