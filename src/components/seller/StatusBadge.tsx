import { PRODUCT_STATUS_LABEL, SELLER_ORDER_STATUS_LABEL, type SellerProductStatus } from "@/lib/seller/model";

/** Text + symbol, never colour alone. */
const ICON: Record<string, string> = { active: "✓", pending_review: "…", rejected: "✕", draft: "✎", inactive: "⏸" };
export function ProductStatusBadge({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--muted)] px-2.5 py-0.5 text-xs font-medium">
      <span aria-hidden>{ICON[status] ?? "•"}</span>
      {PRODUCT_STATUS_LABEL[status as SellerProductStatus] ?? status}
    </span>
  );
}
export const OrderStatusBadge = ({ status }: { status: string }) => (
  <span className="inline-flex rounded-full bg-[var(--muted)] px-2.5 py-0.5 text-xs font-medium">{SELLER_ORDER_STATUS_LABEL[status] ?? status}</span>
);
