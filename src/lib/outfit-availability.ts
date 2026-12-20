import { isOrderable, type LiveProduct } from "@/data/products";
import { findVariant, resolveVariant } from "@/lib/variants";
import type { WardrobeCategory, WardrobeItem } from "@/lib/wardrobe/types";

/** Which wardrobe categories count as "the same kind of piece" for an outfit role. */
export const ROLE_WARDROBE_CATEGORIES: Record<string, WardrobeCategory[]> = {
  top: ["tshirt", "shirt", "hoodie", "sweater"],
  bottom: ["pants", "jeans", "shorts"],
  footwear: ["shoes"],
  outer: ["jacket"],
  accessory: ["accessories"],
};

export type ItemStatus = "available" | "unavailable" | "missing";

export interface OutfitRowInput {
  role: string;
  product?: LiveProduct;
}

/** Availability of one outfit piece, derived only from the real product record. */
export function itemStatus(product: LiveProduct | undefined): ItemStatus {
  if (!product) return "missing";
  return isOrderable(product) ? "available" : "unavailable";
}

export const ITEM_STATUS_LABEL_FA: Record<ItemStatus, string> = {
  available: "موجود در فروشگاه",
  unavailable: "ناموجود",
  missing: "اطلاعات محصول در دسترس نیست",
};

export interface OutfitSummary {
  /** Number of pieces in the outfit. */
  count: number;
  /** Sum of every piece that has a price (available or not). */
  total: number;
  /** Sum of the pieces that can be ordered right now. */
  availableTotal: number;
  availableCount: number;
  unavailableCount: number;
  /** Pieces with no product record, so no price. */
  missingCount: number;
}

export function summarizeOutfit(rows: OutfitRowInput[]): OutfitSummary {
  const s: OutfitSummary = {
    count: rows.length,
    total: 0,
    availableTotal: 0,
    availableCount: 0,
    unavailableCount: 0,
    missingCount: 0,
  };
  for (const r of rows) {
    const st = itemStatus(r.product);
    if (st === "missing") {
      s.missingCount += 1;
      continue;
    }
    const price = Number.isFinite(r.product!.price) ? r.product!.price : 0;
    s.total += price;
    if (st === "available") {
      s.availableCount += 1;
      s.availableTotal += price;
    } else {
      s.unavailableCount += 1;
    }
  }
  return s;
}

/**
 * How many pieces of the same kind the user has in the wardrobe. This is a category-level match
 * (the wardrobe stores photos the user added, not store products), so it never claims the user owns
 * this exact product.
 */
export function wardrobeMatchCount(role: string, items: Pick<WardrobeItem, "category">[]): number {
  const cats = ROLE_WARDROBE_CATEGORIES[role];
  if (!cats) return 0;
  return items.filter((i) => cats.includes(i.category)).length;
}

export interface LineChoice {
  size?: string;
  color?: string;
}

export type CartLinePlan =
  | { ok: true; size: string; color: string; price: number; stock?: number | null; variantId?: string }
  | { ok: false; reason: "unavailable" | "choose" | "variant-out" };

/**
 * Decides whether one outfit piece can go into the cart with the user's explicit size/colour choice.
 * Mirrors OrderPanel: nothing is guessed, a required choice must be made, and a database product needs a
 * real in-stock variant.
 */
export function planCartLine(product: LiveProduct, choice: LineChoice): CartLinePlan {
  if (!isOrderable(product)) return { ok: false, reason: "unavailable" };
  const v = resolveVariant(product, choice.size, choice.color);
  if (!v) return { ok: false, reason: "choose" };
  const dbVariant = findVariant(product, v.size, v.color);
  if (product.source === "db" && (!dbVariant || dbVariant.available < 1)) return { ok: false, reason: "variant-out" };
  return {
    ok: true,
    size: v.size,
    color: v.color,
    price: dbVariant?.price ?? product.price,
    stock: dbVariant ? dbVariant.available : product.stock,
    variantId: dbVariant?.id,
  };
}
