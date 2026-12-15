import { Size } from "@/types";
import { toLatinDigits } from "./numbers";

const range = (from: number, to: number): Size[] =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

export const LETTER_SIZES: Size[] = ["S", "M", "L", "XL", "XXL"];
export const SHOE_SIZES: Size[] = range(39, 45);
export const WAIST_SIZES: Size[] = ["28", "30", "32", "34", "36", "38"];
export const FREE_SIZE: Size[] = ["FREE"];

export const SIZE_PRESETS: { label: string; sizes: Size[] }[] = [
  { label: "حروفی (S–XXL)", sizes: LETTER_SIZES },
  { label: "کفش (۳۹–۴۵)", sizes: SHOE_SIZES },
  { label: "کمر شلوار (۲۸–۳۸)", sizes: WAIST_SIZES },
  { label: "فری‌سایز", sizes: FREE_SIZE },
];

const MAX_SIZES = 30;
const MAX_SIZE_LENGTH = 12;
const MAX_RANGE_SPAN = 30;
const NUMERIC_RANGE = /^(\d{1,3})-(\d{1,3})$/;

export function parseSizes(input: string): Size[] {
  const tokens = toLatinDigits(input)
    .replace(/(\d)\s*[-–—~]\s*(\d)/g, "$1-$2")
    .split(/[\s,،;؛|]+/)
    .filter(Boolean);

  const out: Size[] = [];
  const push = (raw: string) => {
    const size = raw.toUpperCase().slice(0, MAX_SIZE_LENGTH);
    if (!out.includes(size)) out.push(size);
  };

  for (const token of tokens) {
    const m = NUMERIC_RANGE.exec(token);
    if (m) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      const [from, to] = a <= b ? [a, b] : [b, a];
      if (to - from <= MAX_RANGE_SPAN) {
        for (let n = from; n <= to; n++) push(String(n));
        continue;
      }
    }
    push(token);
  }
  return out.slice(0, MAX_SIZES);
}

export const formatSizes = (sizes: readonly Size[]): string => sizes.join(", ");

// ---------------------------------------------------------------------------
// Size kinds & matching
//
// Upper body uses letter sizes (S–XXL), trousers use numeric waist sizes (28–38,
// sometimes written "28/30") and shoes use EU numbers (39–45). A preference for one
// kind must only ever be compared with products of the same kind.
// ---------------------------------------------------------------------------

export type SizeKind = "top" | "bottom" | "shoes";

export const SIZE_KINDS: { kind: SizeKind; label: string; options: Size[] }[] = [
  { kind: "top", label: "بالا‌تنه", options: LETTER_SIZES },
  { kind: "bottom", label: "پایین‌تنه (کمر شلوار)", options: WAIST_SIZES },
  { kind: "shoes", label: "کفش", options: SHOE_SIZES },
];

const KIND_BY_CATEGORY: Record<string, SizeKind> = {
  "oversized-tshirt": "top",
  hoodie: "top",
  jacket: "top",
  "cargo-pants": "bottom",
  sneakers: "shoes",
};

const LETTER = /^(XXS|XS|S|M|L|XL|XXL|XXXL)$/;

/** Approximate waist range (inches) of each letter size, used to compare "M" with "32". */
const WAIST_OF_LETTER: Record<string, [number, number]> = {
  XS: [26, 28],
  S: [28, 30],
  M: [30, 32],
  L: [32, 34],
  XL: [34, 36],
  XXL: [36, 38],
  XXXL: [38, 40],
};

const normalizeSize = (s: string) => toLatinDigits(String(s)).trim().toUpperCase();

function leadingNumber(s: string): number | null {
  const m = /^\d+(?:\.\d+)?/.exec(s);
  return m ? Number(m[0]) : null;
}

/**
 * Which kind of size a product uses. Built-in categories are mapped directly (accessories
 * have no size kind); custom categories are inferred from the sizes they actually define.
 */
export function sizeKindOf(category: string, sizes: readonly Size[] = []): SizeKind | null {
  if (category in KIND_BY_CATEGORY) return KIND_BY_CATEGORY[category];
  if (category === "accessories" || sizes.length === 0) return null;
  const norm = sizes.map(normalizeSize);
  if (norm.every((s) => LETTER.test(s))) return "top";
  const nums = norm.map(leadingNumber);
  if (nums.some((n) => n === null)) return null;
  const values = nums as number[];
  if (values.every((n) => n >= 36 && n <= 50)) return "shoes";
  if (values.every((n) => n >= 24 && n <= 44)) return "bottom";
  return null;
}

function sameSize(wanted: string, available: string, kind: SizeKind): boolean {
  if (wanted === available) return true;
  const w = leadingNumber(wanted);
  const a = leadingNumber(available);
  if (kind === "top") return false;
  if (w !== null && a !== null) return w === a; // "28" vs "28/30", "42" vs "42.0"
  if (kind === "shoes") return false;
  // trousers: a letter size on one side, a waist number on the other
  const [letter, waist] = w === null && a !== null ? [wanted, a] : a === null && w !== null ? [available, w] : [null, null];
  const range = letter ? WAIST_OF_LETTER[letter] : undefined;
  return !!range && waist !== null && waist >= range[0] && waist <= range[1];
}

/** True when the wanted size is offered by a product of the given kind. */
export function sizeMatches(
  wanted: string | undefined,
  available: readonly Size[] | undefined,
  kind: SizeKind
): boolean {
  if (!wanted || !available?.length) return false;
  const w = normalizeSize(wanted);
  return available.some((s) => sameSize(w, normalizeSize(s), kind));
}
