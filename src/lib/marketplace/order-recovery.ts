/**
 * Recovery record for the last online order.
 *
 * The cart and the idempotency key are only cleared once the order was read back from the server. Until then this
 * small record (written BEFORE anything is cleared) lets a refresh, a new tab or a retry find the order again.
 * It holds only what the server already returned (id, public code, totals) — no address, no phone, no prices to trust:
 * the confirmation screen always re-reads the status from the backend.
 */
const KEY = "setchi_last_order_v1";

export type OrderRecovery = { orderId: string; code: string; subtotalIrr: number; shippingIrr: number; totalIrr: number; createdAt: number;
  /** true once the order was read back from the server and shown to the customer; cart + idempotency key are cleared at that point */
  verified: boolean };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const def = (): Store | null => { try { return localStorage; } catch { return null; } };

/** @returns false when the record could not be stored (the caller keeps the cart + key as the fallback). */
export function saveOrderRecovery(r: OrderRecovery, store: Store | null = def()): boolean {
  if (!store) return false;
  try { store.setItem(KEY, JSON.stringify(r)); return true; } catch { return false; }
}

export function loadOrderRecovery(store: Store | null = def()): OrderRecovery | null {
  if (!store) return null;
  try {
    const v = JSON.parse(store.getItem(KEY) ?? "null") as Partial<OrderRecovery> | null;
    if (!v || typeof v.orderId !== "string" || typeof v.code !== "string") return null;
    const n = [v.subtotalIrr, v.shippingIrr, v.totalIrr, v.createdAt].map(Number);
    if (!n.every(Number.isFinite)) return null;
    return { orderId: v.orderId, code: v.code, subtotalIrr: n[0], shippingIrr: n[1], totalIrr: n[2], createdAt: n[3], verified: v.verified === true };
  } catch { return null; }
}

export function clearOrderRecovery(store: Store | null = def()): void {
  try { store?.removeItem(KEY); } catch { /* ignore */ }
}

export function markOrderRecoveryVerified(store: Store | null = def()): void {
  const r = loadOrderRecovery(store);
  if (r) saveOrderRecovery({ ...r, verified: true }, store);
}
