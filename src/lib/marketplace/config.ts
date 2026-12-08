/**
 * SETCHI Marketplace — Architecture v1.0 commercial locks
 */
export const MARKETPLACE = {
  market: "IR" as const,
  futureInternational: true,
  model: "multi_vendor_marketplace" as const,
  checkout: "centralized" as const,
  orderModel: "parent_child" as const,
  pricing: "seller_with_setchi_approval" as const,
  commission: "category_based_snapshot" as const,
  shipping: "setchi_logistics_seller_fulfillment" as const,
  returns: "seller_responsibility_platform_mediation" as const,
  sellerOnboarding: "open_and_invite" as const,
  moneyStorage: "integer_irr" as const,
  currencyCode: "IRR",
  displayCurrencyHint: "تومان (UI) / ریال (DB)",
  sampleCategoryCommissionPct: {
    "t-shirts": 10,
    hoodies: 12,
    pants: 11,
    shoes: 8,
    accessories: 15,
    default: 12,
  } as Record<string, number>,
} as const;

export type AppRole =
  | "customer"
  | "seller"
  | "admin"
  | "super_admin"
  | "support_agent"
  | "logistics_manager";
