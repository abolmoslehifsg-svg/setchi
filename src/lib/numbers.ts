/** Converts Persian (۰-۹) and Arabic-Indic (٠-٩) digits to Latin digits. */
export function toLatinDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

/**
 * Reads a non-negative integer from free text ("۸٫۹۰۰", "890,000", "12 عدد").
 * Returns `fallback` when no digits are found ("0" stays 0) and also when the number is
 * not a safe integer (e.g. 30 digits), so callers never receive 1e+30 or Infinity.
 */
export function parseIntLoose(value: string, fallback = 0): number {
  const digits = toLatinDigits(value).replace(/[^\d]/g, "");
  if (!digits) return fallback;
  const n = Number(digits);
  return Number.isSafeInteger(n) ? n : fallback;
}
