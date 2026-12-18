/**
 * Search helpers shared by the database search (mirrors `public.fa_norm` in supabase/migrations/20261220_search_products.sql)
 * and the demo-mode local search. Pure functions only.
 */
import { MAX_PRICE_TOMAN } from "@/lib/money";

export const MAX_QUERY_LENGTH = 80;
export const SEARCH_PAGE_SIZE = 12;
/** Deepest offset the UI will ever request (the database caps at 1000 as well). */
export const MAX_SEARCH_OFFSET = 480;
/** Next "load more" offset, or null when there is nothing more to load or the cap is reached. */
export const nextSearchOffset = (loaded: number, total: number): number | null =>
  loaded < total && loaded <= MAX_SEARCH_OFFSET ? loaded : null;

const FROM = "يكۀ‌" + "۰۱۲۳۴۵۶۷۸۹" + "٠١٢٣٤٥٦٧٨٩" + "ـ";
const TO = "یکه " + "0123456789" + "0123456789"; // tatweel (last in FROM) has no counterpart ⇒ removed, like SQL translate()
const MAP = new Map<string, string>([...FROM].map((c, i) => [c, TO[i] ?? ""]));

/** Same result as SQL `fa_norm()`: Arabic ي/ك → Persian ی/ک, ZWNJ → space, Persian/Arabic digits → ASCII, tatweel removed, lower-case. */
export function normalizeFa(s: string): string {
  let out = "";
  for (const ch of s ?? "") out += MAP.has(ch) ? MAP.get(ch)! : ch;
  return out.toLowerCase();
}

/** Cleans what the user typed: control chars removed, whitespace collapsed, length capped. Never throws. */
export function sanitizeQuery(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH);
}

export type SearchFilters = {
  q: string;
  category?: string;
  color?: string;
  size?: string;
  /** toman, whole numbers */
  minPrice?: number;
  maxPrice?: number;
};

/** "12 345" / "۱۲٬۳۴۵" → 12345; empty/invalid/negative/too large → undefined (the filter is simply not applied). */
export function parseTomanInput(raw: unknown): number | undefined {
  if (typeof raw !== "string" && typeof raw !== "number") return undefined;
  const digits = normalizeFa(String(raw)).replace(/[\s,٬،.]/g, "");
  if (!/^\d{1,12}$/.test(digits)) return undefined;
  const n = Number(digits);
  return n >= 0 && n <= MAX_PRICE_TOMAN ? n : undefined;
}

/** A search runs only with a text of at least 2 characters or at least one filter. */
export const hasSearchCriteria = (f: SearchFilters) =>
  f.q.length >= 2 || Boolean(f.category || f.color || f.size || f.minPrice != null || f.maxPrice != null);

/**
 * Database semantics: a product matches when ONE active variant satisfies colour AND size AND price range together.
 * Demo products without variants are treated as a single variant (own price) offering every listed colour/size.
 */
function hasMatchingVariant(
  p: { colors?: string[]; sizes?: string[]; price: number; variants?: { color: string; size: string; price: number }[] },
  f: SearchFilters,
): boolean {
  if (!f.color && !f.size && f.minPrice == null && f.maxPrice == null) return true;
  const inRange = (price: number) => (f.minPrice == null || price >= f.minPrice) && (f.maxPrice == null || price <= f.maxPrice);
  const colorOk = (c: string) => !f.color || normalizeFa(c) === normalizeFa(f.color);
  const sizeOk = (s: string) => !f.size || s.toUpperCase() === f.size.toUpperCase();
  if (p.variants?.length) return p.variants.some((v) => colorOk(v.color) && sizeOk(v.size) && inRange(v.price));
  return inRange(p.price) && (!f.color || (p.colors ?? []).some(colorOk)) && (!f.size || (p.sizes ?? []).some(sizeOk));
}

/** Demo mode: filters the LOCAL catalog (the same products the demo storefront shows). No second dataset. */
export function searchLocalProducts<
  P extends {
    nameFa: string; name: string; descriptionFa?: string; description?: string; category: string; categoryFa?: string;
    brandFa?: string; tags?: string[]; colors?: string[]; sizes?: string[]; price: number;
    /** when present, colour/size/price are matched on ONE variant jointly (same semantics as the database search) */
    variants?: { color: string; size: string; price: number }[];
  },
>(list: P[], f: SearchFilters): P[] {
  const q = normalizeFa(f.q);
  const rank = (p: P) => {
    if (!q) return 3;
    if (normalizeFa(p.nameFa).includes(q) || normalizeFa(p.name).includes(q)) return 0;
    if (normalizeFa(p.brandFa ?? "").includes(q)) return 1;
    if (normalizeFa(p.categoryFa ?? "").includes(q) || normalizeFa(p.category).includes(q)) return 2;
    return 3;
  };
  const matches = (p: P) =>
    !q ||
    [p.nameFa, p.name, p.descriptionFa ?? "", p.description ?? "", p.brandFa ?? "", p.categoryFa ?? "", p.category, ...(p.tags ?? [])].some((t) =>
      normalizeFa(t).includes(q)
    );
  return list
    .filter((p) => matches(p))
    .filter((p) => !f.category || p.category === f.category)
    .filter((p) => hasMatchingVariant(p, f))
    .map((p, i) => ({ p, i, r: rank(p) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.p);
}
