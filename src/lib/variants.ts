import type { StorefrontVariant } from "@/data/products";


/**
 * Products such as accessories may legitimately have no size and/or colour
 * (`publishIssues` only warns about it). Such lines are stored with these
 * placeholders so the cart/order model keeps one shape.
 */
export const NO_SIZE = "FREE";
export const NO_COLOR = "-";

type WithOptions = { sizes?: string[]; colors?: string[] };

export const hasSizes = (p: WithOptions) => (p.sizes?.length ?? 0) > 0;
export const hasColors = (p: WithOptions) => (p.colors?.length ?? 0) > 0;

/**
 * The size/colour to put in the cart. A choice is only required where the product
 * actually offers options; returns null while a required choice is still missing.
 */
export function resolveVariant(
  p: WithOptions,
  size: string | undefined,
  color: string | undefined
): { size: string; color: string } | null {
  if (hasSizes(p) && !size) return null;
  if (hasColors(p) && !color) return null;
  return { size: hasSizes(p) ? (size as string) : NO_SIZE, color: hasColors(p) ? (color as string) : NO_COLOR };
}

/** "سایز M · رنگ Black", skipping placeholders. Empty string when there is nothing to show. */
export function variantLabelFa(size: string, color: string): string {
  return [size !== NO_SIZE && `سایز ${size}`, color !== NO_COLOR && `رنگ ${color}`].filter(Boolean).join(" · ");
}

/**
 * Does this cart line's size/colour still exist in the CURRENT catalog entry?
 * Returns a Persian reason, or null when the variant is valid.
 */
export function variantIssue(p: WithOptions | undefined, size: string, color: string): string | null {
  if (!p) return "این محصول دیگر در کاتالوگ نیست.";
  const sizeOk = hasSizes(p) ? (p.sizes as string[]).includes(size) : size === NO_SIZE;
  const colorOk = hasColors(p) ? (p.colors as string[]).includes(color) : color === NO_COLOR;
  if (!sizeOk && !colorOk) return "سایز و رنگ انتخاب‌شده دیگر موجود نیست.";
  if (!sizeOk) return "سایز انتخاب‌شده دیگر موجود نیست.";
  if (!colorOk) return "رنگ انتخاب‌شده دیگر موجود نیست.";
  return null;
}

type WithVariants = WithOptions & { source?: "db"; variants?: StorefrontVariant[] };

/** The database variant for a chosen size/colour (only for products read from the DB). */
export function findVariant(p: WithVariants, size: string, color: string): StorefrontVariant | undefined {
  if (p.source !== "db") return undefined;
  return p.variants?.find((v) => v.size === size && v.color === color);
}

/**
 * Can this size/colour choice still lead to an orderable variant? `size`/`color` may be undefined (not chosen yet):
 * then ANY variant matching the chosen part with stock counts. Local products are always "available" here.
 */
export function choiceAvailable(p: WithVariants, size: string | undefined, color: string | undefined): boolean {
  if (p.source !== "db") return true;
  return (p.variants ?? []).some(
    (v) => v.available >= 1 && (!size || v.size === size) && (!color || v.color === color)
  );
}
