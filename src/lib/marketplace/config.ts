/**
 * SETCHI Marketplace — Architecture v1.0 commercial locks
 * Single source for commission defaults and category mapping.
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
  /** Storage unit in DB / ledger */
  moneyStorage: "integer_irr" as const,
  currencyCode: "IRR" as const,
  /** UI shows تومان; store IRR (1 تومان = 10 IRR) when migrating to live payments */
  displayCurrency: "toman" as const,
  irrPerToman: 10,
  /** Default seller commission % when category unknown */
  defaultCommissionPct: 12,
  sampleCategoryCommissionPct: {
    "oversized-tshirt": 10,
    hoodie: 12,
    "cargo-pants": 11,
    jacket: 12,
    sneakers: 8,
    accessories: 15,
    // legacy aliases
    "t-shirts": 10,
    hoodies: 12,
    pants: 11,
    shoes: 8,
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

/** Shared budget bands (toman display units used by current seed prices). */
export const BUDGET_BANDS = {
  budget: { max: 5_000_000, label: "اقتصادی (کمتر از ۵ م)" },
  mid: { min: 5_000_000, max: 8_000_000, label: "متوسط (۵ تا کمتر از ۸ م)" },
  premium: { min: 8_000_000, label: "پریمیوم (۸ م به بالا)" },
} as const;
