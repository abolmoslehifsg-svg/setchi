export const MARKETPLACE = {
  country: process.env.NEXT_PUBLIC_MARKET_COUNTRY || "IR",
  defaultCommissionPct: Number(process.env.NEXT_PUBLIC_DEFAULT_COMMISSION_PCT || 15),
  shippingMode: (process.env.NEXT_PUBLIC_SHIPPING_MODE || "seller") as "seller" | "central" | "hybrid",
  sellerOnboarding: (process.env.NEXT_PUBLIC_SELLER_ONBOARDING || "invite") as "invite" | "open" | "both",
  pricingOwner: "seller" as const,
  refundMode: "seller_with_admin_arbitration" as const,
  currency: "IRT",
  currencyLabel: "تومان",
} as const;

export type UserRole = "customer" | "seller" | "admin" | "super_admin";
