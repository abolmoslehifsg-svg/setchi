/**
 * THE currency contract (single authoritative place).
 *
 *  - Customers SEE and the local (browser) catalog STORES toman (`Toman`).
 *  - The database stores IRR (rial) for EVERY monetary column (`Irr`), as bigint. 1 toman = 10 IRR.
 *  - The only place a value changes unit is `tomanToIrr` / `irrToToman` below. Nothing else multiplies by 10.
 *  - Local WhatsApp/Telegram orders are toman end to end; they never touch the database.
 *
 * `Toman` and `Irr` are compile-time brands: passing one where the other is expected is a type error.
 */
export type Toman = number & { readonly __unit: "toman" };
export type Irr = number & { readonly __unit: "irr" };

export const IRR_PER_TOMAN = 10;
/** Largest price accepted anywhere in the UI (10 billion toman). Keeps every sum far below 2^53. */
export const MAX_PRICE_TOMAN = 10_000_000_000;

const isMoney = (n: number) => Number.isSafeInteger(n) && n >= 0;

export function toman(n: number): Toman {
  if (!isMoney(n)) throw new RangeError(`invalid toman amount: ${n}`);
  return n as Toman;
}

export function irr(n: number): Irr {
  if (!isMoney(n)) throw new RangeError(`invalid IRR amount: ${n}`);
  return n as Irr;
}

export function tomanToIrr(t: Toman): Irr {
  return irr(t * IRR_PER_TOMAN);
}

/** Exact only when the rial amount is a whole number of toman; otherwise throws (never rounds money silently). */
export function irrToToman(v: Irr): Toman {
  if (v % IRR_PER_TOMAN !== 0) throw new RangeError(`${v} IRR is not a whole number of toman`);
  return toman(v / IRR_PER_TOMAN);
}

/** Sum that throws instead of silently losing precision. */
export function sumMoney(values: number[]): number {
  let total = 0;
  for (const v of values) {
    if (!isMoney(v)) throw new RangeError(`invalid money value: ${v}`);
    total += v;
    if (!Number.isSafeInteger(total)) throw new RangeError("money total exceeds the safe integer range");
  }
  return total;
}

/**
 * Parses a database money value. PostgREST may deliver bigint columns as number or as string; anything that
 * is not an exact, non-negative safe integer is rejected instead of being rounded.
 */
export function parseIrr(value: number | bigint | string): Irr {
  if (typeof value === "bigint") {
    if (value < BigInt(0) || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError(`IRR amount out of range: ${value}`);
    return irr(Number(value));
  }
  if (typeof value === "string") {
    if (!/^\d{1,16}$/.test(value.trim())) throw new RangeError(`invalid IRR amount: ${value}`);
    return irr(Number(value.trim()));
  }
  return irr(value);
}

const FA = new Intl.NumberFormat("fa-IR");
const FA_FRACTION = new Intl.NumberFormat("fa-IR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Display helper for TOMAN amounts: accepts number or bigint. Never touches the unit. */
export function formatToman(value: number | bigint): string {
  return FA.format(value) + " تومان";
}

/** Display helper for an IRR amount from the database: converts exactly once; a sub-toman remainder is shown, not rounded away. */
export function formatIrrAsToman(value: number | bigint | string): string {
  const v = parseIrr(value);
  return v % IRR_PER_TOMAN === 0 ? formatToman(v / IRR_PER_TOMAN) : FA_FRACTION.format(v / IRR_PER_TOMAN) + " تومان";
}
