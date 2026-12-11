import { formatPrice } from "@/data/products";
import { toLatinDigits } from "./numbers";

export interface OrderSource {
  kind: "outfit" | "product";
  id: string;
  title: string;
}

export interface OrderLine {
  productId: string;
  nameFa: string;
  size: string;
  color: string;
  quantity: number;
  price: number;
  source?: OrderSource;
}

export interface Customer {
  name: string;
  phone: string;
  address: string;
  note: string;
}

export const ORDER_CHANNELS = {
  telegram: (process.env.NEXT_PUBLIC_ORDER_TELEGRAM ?? "").replace(/^@/, "").trim(),
  whatsapp: toLatinDigits(process.env.NEXT_PUBLIC_ORDER_WHATSAPP ?? "").replace(/\D/g, ""),
};

export function newOrderCode(): string {
  const stamp = Date.now().toString(36).slice(-4);
  const rand = Math.random().toString(36).slice(2, 4);
  return `ST-${stamp}${rand}`.toUpperCase();
}

export const isValidPhone = (phone: string) =>
  toLatinDigits(phone).replace(/\D/g, "").length >= 10;

export function buildOrderMessage(code: string, customer: Customer, lines: OrderLine[]): string {
  const total = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
  const head = [
    `درخواست سفارش ستچی — کد ${code}`,
    `نام: ${customer.name.trim()}`,
    `موبایل: ${customer.phone.trim()}`,
    `آدرس: ${customer.address.trim()}`,
  ];
  if (customer.note.trim()) head.push(`توضیحات: ${customer.note.trim()}`);

  const body = lines.map((l, i) => {
    const rows = [
      `${i + 1}) ${l.nameFa} (کد ${l.productId})`,
      `   سایز ${l.size} · رنگ ${l.color} · ${l.quantity} عدد · ${formatPrice(l.price * l.quantity)}`,
    ];
    if (l.source) {
      rows.push(`   از ${l.source.kind === "outfit" ? "ست" : "محصول"}: ${l.source.title} (${l.source.id})`);
    }
    return rows.join("\n");
  });

  return [...head, "", ...body, "", `جمع تقریبی کالا: ${formatPrice(total)}`, "(ارسال جداگانه اعلام می‌شود)"].join("\n");
}

export function whatsappLink(message: string): string | null {
  return ORDER_CHANNELS.whatsapp
    ? `https://wa.me/${ORDER_CHANNELS.whatsapp}?text=${encodeURIComponent(message)}`
    : null;
}

export function telegramLink(): string | null {
  return ORDER_CHANNELS.telegram ? `https://t.me/${ORDER_CHANNELS.telegram}` : null;
}

const LOCAL_ORDERS_KEY = "setchi_local_orders_v1";
const PENDING_KEY = "setchi_order_pending_v1";

export type LocalOrderRecord = {
  code: string;
  at: number;
  customer: Customer;
  lines: OrderLine[];
  total: number;
  channel: string;
  status?: "prepared" | "confirmed" | "failed";
};

/** Upsert by code — never create a second record for the same order code. */
export function saveLocalOrder(order: LocalOrderRecord): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(LOCAL_ORDERS_KEY);
    const list: LocalOrderRecord[] = raw ? JSON.parse(raw) : [];
    const idx = list.findIndex((o) => o.code === order.code);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...order, at: Date.now() };
    } else {
      list.unshift(order);
    }
    localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    /* ignore */
  }
}

export type PendingOrder = {
  code: string;
  message: string;
  channel: string;
  customer: Customer;
  at: number;
};

export function setPendingOrder(p: PendingOrder | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!p) localStorage.removeItem(PENDING_KEY);
    else localStorage.setItem(PENDING_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

export function getPendingOrder(): PendingOrder | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingOrder;
    if (Date.now() - (p.at || 0) > 2 * 60 * 60 * 1000) {
      localStorage.removeItem(PENDING_KEY);
      return null;
    }
    return p;
  } catch {
    return null;
  }
}
