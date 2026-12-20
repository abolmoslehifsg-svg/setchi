export type SellerStatus = "pending" | "approved" | "rejected" | "suspended";
export type ProductStatus = "draft" | "pending_review" | "active" | "inactive" | "rejected";

export interface Profile {
  id: string;
  role: "customer" | "seller" | "admin" | "super_admin";
  display_name: string | null;
  phone: string | null;
  avatar_url: string | null;
}

export interface Seller {
  id: string;
  owner_id: string;
  shop_name: string;
  slug: string;
  description: string | null;
  city?: string | null;
  status: SellerStatus;
  commission_pct: number;
}

export interface SellerBucket {
  sellerId: string;
  lines: {
    variantId: string;
    quantity: number;
    unitPrice: number;
    titleFa: string;
    size: string;
    color: string;
  }[];
  itemsSubtotal: number;
  shippingFee: number;
  commissionPct: number;
  commissionAmount: number;
  sellerNet: number;
}
