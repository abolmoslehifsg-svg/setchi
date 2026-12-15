/** Cart quantity rules. Used by CartContext (every mutation path), the cart page and order validation. */
export const MAX_LINE_QUANTITY = 10;

/**
 * Highest quantity allowed for a line: the global cap, lowered by known stock.
 * Stock contract: null/undefined = not tracked -> only the global cap applies.
 * A number is a tracked stock: negative -> 0, fractions floor. NaN and any non-number are invalid -> 0 (fail closed).
 * +Infinity is treated as "plenty" (global cap). This is a usability guard only: the database stays authoritative.
 */
export function maxQuantityFor(stock: number | null | undefined): number {
  if (stock === null || stock === undefined) return MAX_LINE_QUANTITY;
  if (typeof stock !== "number" || Number.isNaN(stock)) return 0;
  return Math.max(0, Math.min(MAX_LINE_QUANTITY, Math.floor(stock)));
}

/**
 * Normalises a requested quantity. Returns null for values that can never be valid
 * (NaN, ±Infinity, non-numbers); otherwise a whole number in 0..max (0 means "remove").
 * Fractions are truncated, negatives become 0, huge values are clamped.
 */
export function sanitizeQuantity(q: unknown, max: number = MAX_LINE_QUANTITY): number | null {
  if (typeof q !== "number" || !Number.isFinite(q)) return null;
  return Math.min(max, Math.max(0, Math.trunc(q)));
}
