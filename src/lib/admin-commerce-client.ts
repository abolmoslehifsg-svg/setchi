import { call, type LiveClient } from "@/lib/admin-live-client";

/** Admin orders / refunds / logistics / finance RPCs (migration 20261233). Database answers only; authorization is in PostgreSQL. */
export type Irr = number | string;
export type OrderDetail = {
  order: { id: string; order_code: string | null; status: string; stock_state: string; subtotal: Irr; shipping_total: Irr; grand_total: Irr; created_at: string; expires_at: string | null; address: Record<string, unknown> | null };
  items: { title: string; size: string; color: string; quantity: number; line_total: Irr }[];
  seller_orders: { id: string; seller: string; status: string; items_subtotal: Irr; commission_amount: Irr; seller_net: Irr; shipment: null | { status: string; carrier: string | null; tracking_code: string | null; shipped_at: string | null; delivered_at: string | null } }[];
  payment_attempts: { gateway: string; status: string; amount: Irr; created_at: string; settled_at: string | null }[];
  refunds: { id: string; status: string; amount: Irr; reason: string | null }[];
};
export const fetchOrderDetail = (c: LiveClient | null, id: string) => call<OrderDetail>(c, "admin_order_detail", { p_id: id });
export const cancelOrder = (c: LiveClient | null, id: string) => call<{ id: string; status: string }>(c, "admin_cancel_order", { p_id: id });

export type RefundRow = { id: string; order_id: string; order_code: string | null; status: string; amount: Irr; reason: string | null; created_at: string };
export const listRefunds = (c: LiveClient | null, status: string | null = null) => call<RefundRow[]>(c, "admin_list_refunds", { p_status: status });
export const decideRefund = (c: LiveClient | null, id: string, decision: "approved" | "rejected") => call<{ id: string; status: string }>(c, "admin_decide_refund", { p_id: id, p_decision: decision });

export type ShipmentRow = { seller_order_id: string; order_id: string; order_code: string | null; shop_name: string; status: string; carrier: string | null; tracking_code: string | null; shipped_at: string | null; delivered_at: string | null; created_at: string };
export const listShipments = (c: LiveClient | null, status: string | null = null, limit = 50, offset = 0) => call<{ total: number; rows: ShipmentRow[] }>(c, "admin_list_shipments", { p_status: status, p_limit: limit, p_offset: offset });
export const confirmDelivery = (c: LiveClient | null, sellerOrderId: string) => call<{ id: string; status: string; order_status: string }>(c, "admin_confirm_delivery", { p_seller_order_id: sellerOrderId });
export const updateTracking = (c: LiveClient | null, sellerOrderId: string, carrier: string, code: string) => call<{ id: string }>(c, "admin_update_tracking", { p_seller_order_id: sellerOrderId, p_carrier: carrier, p_tracking_code: code });

export type FinanceSummary = {
  payments: { verified_count: number; verified_irr: Irr; pending_count: number; failed_count: number; review_count: number };
  revenue_irr: Irr; commission_irr: Irr; seller_payable_irr: Irr;
  refunds: { requested_count: number; requested_irr: Irr; approved_irr: Irr; refunded_irr: Irr };
  settlements: { requested_irr: Irr; paid_irr: Irr };
  ledger_issues: number;
};
export const fetchFinanceSummary = (c: LiveClient | null) => call<FinanceSummary>(c, "admin_finance_summary");
export type AttemptRow = { id: string; order_id: string; order_code: string | null; gateway: string; status: string; amount: Irr; created_at: string; settled_at: string | null };
export const listPaymentAttempts = (c: LiveClient | null, status: string | null = null) => call<AttemptRow[]>(c, "admin_list_payment_attempts", { p_status: status });
export type SettlementRow = { id: string; shop_name: string; amount: Irr; status: string; period_start: string | null; period_end: string | null; paid_at: string | null; created_at: string };
export const listSettlements = (c: LiveClient | null) => call<SettlementRow[]>(c, "admin_list_settlements");
export const reconcile = (c: LiveClient | null) => call<{ kind: string; order_id: string | null; detail: string }[]>(c, "admin_reconcile");
