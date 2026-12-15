import { toLatinDigits } from "./numbers";

/**
 * Normalises an Iranian MOBILE number to the local form `09xxxxxxxxx`, or returns null.
 * Accepts Persian/Arabic digits, spaces, dashes, dots, parentheses, zero-width characters and the
 * prefixes `0`, `+98`, `0098`, `98`. Rejects landlines and anything that is not structurally `09` + 9 digits.
 * Deliberately NO repeated-digit / sequence heuristics: real subscribers can own such numbers.
 * The same contract is implemented by `public.normalize_iran_mobile()` in supabase/commerce.sql.
 */
export function normalizeIranMobile(input: string): string | null {
  const cleaned = toLatinDigits(input).replace(/[\s\-.()‌‎‏ ]/g, "");
  let local: string;
  if (/^\+989\d{9}$/.test(cleaned)) local = "0" + cleaned.slice(3);
  else if (/^00989\d{9}$/.test(cleaned)) local = "0" + cleaned.slice(4);
  else if (/^989\d{9}$/.test(cleaned)) local = "0" + cleaned.slice(2);
  else if (/^09\d{9}$/.test(cleaned)) local = cleaned;
  else return null;

  return local;
}

export const isValidIranMobile = (input: string): boolean => normalizeIranMobile(input) !== null;
