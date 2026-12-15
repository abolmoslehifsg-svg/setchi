import { formatPrice } from "@/data/products";
import { toLatinDigits } from "./numbers";
import { isValidIranMobile } from "./phone";
import { variantLabelFa } from "./variants";
import { readJson, readList, removeKey, writeJson } from "./storage";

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

const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32: no I, L, O, U

/** Cryptographically random bytes; Math.random() is only a last-resort fallback for ancient browsers. */
function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(out);
  else for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}

/**
 * Human-readable DISPLAY code, e.g. ST-7K2M9QX4PA (10 chars = 50 random bits).
 * It is not the primary key: records are keyed by `newOrderId()`; the code is what customers quote.
 */
export function newOrderCode(): string {
  let code = "";
  for (const b of randomBytes(10)) code += CODE_ALPHABET[b % 32];
  return `ST-${code}`;
}

/** Collision-free primary identifier of a local order record. */
export function newOrderId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `o-${Date.now().toString(36)}-${[...randomBytes(8)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export const isValidPhone = (phone: string) => isValidIranMobile(phone);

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
      `   ${[variantLabelFa(l.size, l.color), `${l.quantity} عدد`, formatPrice(l.price * l.quantity)].filter(Boolean).join(" · ")}`,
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
  /** primary identifier (uuid); optional only for records written by older versions */
  id?: string;
  /** display code shown to the customer */
  code: string;
  at: number;
  customer: Customer;
  lines: OrderLine[];
  total: number;
  channel: string;
  status?: "prepared" | "confirmed" | "failed";
};

/**
 * Upsert of ONE order across its life (prepared -> confirmed). Matching uses the record `id`;
 * records from older versions (no id) fall back to the code. A *different* order that happens to
 * carry the same display code is never overwritten: the call returns false instead.
 */
export function saveLocalOrder(order: LocalOrderRecord): boolean {
  const list = readList<LocalOrderRecord>(LOCAL_ORDERS_KEY);
  const idx = list.findIndex((o) => (order.id && o.id ? o.id === order.id : o.code === order.code));
  const clash = list.some((o, i) => i !== idx && o.code === order.code);
  if (clash || (idx >= 0 && order.id && list[idx].id && list[idx].id !== order.id)) return false;
  if (idx >= 0) list[idx] = { ...list[idx], ...order, at: Date.now() };
  else list.unshift(order);
  return writeJson(LOCAL_ORDERS_KEY, list.slice(0, 50));
}

/** True when a record with this order code is in the local order list. */
export function hasLocalOrder(code: string): boolean {
  return readList<LocalOrderRecord>(LOCAL_ORDERS_KEY).some((o) => o.code === code);
}

export type PendingOrder = {
  id?: string;
  code: string;
  message: string;
  channel: string;
  customer: Customer;
  /** snapshot of what the message contains; optional only for pending orders written by older versions */
  lines?: OrderLine[];
  total?: number;
  at: number;
};

const sumLines = (lines: OrderLine[]) => lines.reduce((sum, l) => sum + l.price * l.quantity, 0);

const isValidOrderLine = (l: unknown): l is OrderLine => {
  const x = l as Partial<OrderLine> | null;
  return (
    !!x &&
    typeof x.productId === "string" &&
    typeof x.nameFa === "string" &&
    typeof x.size === "string" &&
    typeof x.color === "string" &&
    typeof x.quantity === "number" && Number.isSafeInteger(x.quantity) && x.quantity > 0 &&
    typeof x.price === "number" && Number.isSafeInteger(x.price) && x.price >= 0
  );
};

/**
 * The record stored when the customer confirms "I sent it".
 *  - Modern pending orders carry their own snapshot (the data the message was built from): it is used as is
 *    and is never replaced by the live cart.
 *  - Legacy pending orders (written before snapshots existed: no usable `lines`) have nothing to preserve,
 *    so the fallback (the current cart converted with the same line builder) is used and the total is
 *    recalculated from those lines, so lines and total always agree.
 * The result always has a `lines` array.
 */
export function confirmedRecord(
  p: PendingOrder,
  fallback: { lines: OrderLine[]; total?: number }
): LocalOrderRecord {
  const hasSnapshot = Array.isArray(p.lines) && p.lines.length > 0 && p.lines.every(isValidOrderLine);
  const lines = hasSnapshot ? (p.lines as OrderLine[]) : fallback.lines.filter(isValidOrderLine);
  const total =
    hasSnapshot && typeof p.total === "number" && Number.isSafeInteger(p.total) && p.total >= 0 ? p.total : sumLines(lines);
  return {
    id: p.id,
    code: p.code,
    at: Date.now(),
    customer: p.customer,
    lines,
    total,
    channel: p.channel,
    status: "confirmed",
  };
}

const PENDING_MAX_AGE_MS = 2 * 60 * 60 * 1000;

export function setPendingOrder(p: PendingOrder | null): boolean {
  if (!p) {
    removeKey(PENDING_KEY);
    return true;
  }
  return writeJson(PENDING_KEY, p);
}

export function getPendingOrder(): PendingOrder | null {
  const p = readJson<PendingOrder | null>(PENDING_KEY, null);
  if (!p?.code || !p.customer) return null;
  if (Date.now() - (p.at || 0) > PENDING_MAX_AGE_MS) {
    removeKey(PENDING_KEY);
    return null;
  }
  return p;
}
