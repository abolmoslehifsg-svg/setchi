"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import type { OrderSource } from "@/lib/order";

export interface CartItem {
  productId: string;
  nameFa: string;
  price: number;
  image: string;
  size: string;
  color: string;
  quantity: number;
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
    next: { size?: string; color?: string }
  ) => void;
  clearCart: () => void;
  totalItems: number;
  totalPrice: number;
}

const CartContext = createContext<CartContextType | null>(null);
const STORAGE_KEY = "setchi_cart";

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setItems(JSON.parse(saved));
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    }
  }, [items, hydrated]);

  const addItem = (item: CartItem) => {
    setItems((prev) => {
      const existing = prev.find(
        (i) =>
          i.productId === item.productId &&
          i.size === item.size &&
          i.color === item.color
      );
      if (existing) {
        return prev.map((i) =>
          i.productId === item.productId &&
          i.size === item.size &&
          i.color === item.color
            ? { ...i, quantity: i.quantity + item.quantity }
            : i
        );
      }
      return [...prev, item];
    });
  };

  const removeItem = (productId: string, size: string, color: string) => {
    setItems((prev) =>
      prev.filter(
        (i) => !(i.productId === productId && i.size === size && i.color === color)
      )
    );
  };

  const updateQuantity = (
    productId: string,
    size: string,
    color: string,
    quantity: number
  ) => {
    if (quantity <= 0) {
      removeItem(productId, size, color);
      return;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.productId === productId && i.size === size && i.color === color
          ? { ...i, quantity }
          : i
      )
    );
  };

  const updateVariant = (
    productId: string,
    oldSize: string,
    oldColor: string,
    next: { size?: string; color?: string }
  ) => {
    setItems((prev) => {
      const idx = prev.findIndex(
        (i) => i.productId === productId && i.size === oldSize && i.color === oldColor
      );
      if (idx < 0) return prev;
      const cur = prev[idx];
      const size = next.size ?? cur.size;
      const color = next.color ?? cur.color;
      if (size === cur.size && color === cur.color) return prev;

      const rest = prev.filter((_, i) => i !== idx);
      const collision = rest.findIndex(
        (i) => i.productId === productId && i.size === size && i.color === color
      );
      if (collision >= 0) {
        return rest.map((i, j) =>
          j === collision ? { ...i, quantity: i.quantity + cur.quantity } : i
        );
      }
      return [...rest, { ...cur, size, color }];
    });
  };

  const clearCart = () => setItems([]);

  const totalItems = items.reduce((sum, i) => sum + i.quantity, 0);
  const totalPrice = items.reduce((sum, i) => sum + i.price * i.quantity, 0);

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
        totalPrice,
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
