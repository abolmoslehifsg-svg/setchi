/**
 * Style Advisor — size matching (pure).
 *
 * Two clearly separated levels:
 *  - "verified": the product carries its own size chart (`sizeChart`, garment measurements in cm) and the chosen size is
 *    compared with the user's measurements, dimension by dimension, against an ease range for the wanted fit.
 *  - "estimated": no chart -> a generic conversion of body measurements into a letter / waist size. Always approximate.
 * Nothing is invented: without usable measurements the result is "none". Only variants that are really in stock are offered.
 *
 * `sizeChart` is NOT in the current product schema (see the optional schema proposal in the delivery notes). The engine reads it
 * when a product has it, and treats every product without it as "no chart".
 */
import type { LiveProduct } from "@/data/products";
import { sizeKindOf, sizeMatches, type SizeKind } from "@/lib/sizes";
import type { FitPreference } from "@/types";
import type { Measurements } from "./lib/style-advisor/profile";

/** Garment measurements of one size, cm. chest/waist/hips are the FULL circumference of the garment (not half-width). */
export type SizeChartRow = { chestCm?: number; waistCm?: number; hipsCm?: number; shouldersCm?: number; inseamCm?: number; lengthCm?: number };
export type SizeChart = Record<string, SizeChartRow>;
export type ChartedProduct = LiveProduct & { sizeChart?: SizeChart };

export type SizeStatus = "verified" | "estimated" | "none" | "no-fit";
export type SizeAssessment = {
  status: SizeStatus;
  /** size to look at (an in-stock one) */
  size?: string;
  /** other in-stock sizes that are also plausible */
  alternatives: string[];
  /** which measurements were actually compared (verified) or used (estimated) */
  checked: string[];
  /** Persian, user-facing: says exactly how reliable the statement is */
  note: string;
  /** database products: an in-stock variant of `size` (prefers `preferColors`) */
  variantId?: string;
  variantColor?: string;
  /** garment length of the recommended size relative to height, when both are known (chart only) */
  lengthCm?: number;
  /** estimate exists but that size is not in stock (so no size is suggested) */
  unavailableEstimate?: string;
};

const MAX_CHART_SIZES = 20;
const RANGE: Record<keyof SizeChartRow, [number, number]> = {
  chestCm: [60, 200], waistCm: [40, 200], hipsCm: [60, 220], shouldersCm: [25, 80], inseamCm: [40, 120], lengthCm: [30, 150],
};

/** Reads and sanitises a chart (untrusted data): keeps only finite numbers inside plausible ranges; drops empty rows. */
export function readSizeChart(p: ChartedProduct): SizeChart | null {
  const raw = p.sizeChart;
  if (!raw || typeof raw !== "object") return null;
  const out: SizeChart = {};
  for (const [size, row] of Object.entries(raw).slice(0, MAX_CHART_SIZES)) {
    if (!row || typeof row !== "object") continue;
    const clean: SizeChartRow = {};
    for (const k of Object.keys(RANGE) as (keyof SizeChartRow)[]) {
      const v = (row as SizeChartRow)[k];
      if (typeof v === "number" && Number.isFinite(v) && v >= RANGE[k][0] && v <= RANGE[k][1]) clean[k] = v;
    }
    if (Object.keys(clean).length) out[size.trim().toUpperCase()] = clean;
  }
  return Object.keys(out).length ? out : null;
}

/** Fit of a product as far as the catalog says so (`fit` field, then tags/name/description keywords). null = unknown: never claimed. */
export function productFit(p: LiveProduct): FitPreference | null {
  if (p.fit) return p.fit;
  const text = [...p.tags, p.name, p.description].join(" ").toLowerCase();
  if (/(oversized|boxy|baggy|relaxed|wide|drop(ped)? shoulder)/.test(text)) return "oversized";
  if (/(slim|skinny|fitted)/.test(text)) return "slim";
  return null;
}

/** Wanted garment-minus-body difference (cm) per dimension and fit. Typical industry ranges, used as guidance only. */
export const EASE: Record<"chestCm" | "waistCm" | "hipsCm" | "shouldersCm" | "inseamCm", Record<FitPreference, [number, number]>> = {
  chestCm: { slim: [4, 12], regular: [10, 20], oversized: [18, 40] },
  waistCm: { slim: [-2, 6], regular: [-2, 10], oversized: [-2, 14] },
  hipsCm: { slim: [2, 8], regular: [6, 16], oversized: [12, 30] },
  shouldersCm: { slim: [-1, 2], regular: [0, 4], oversized: [2, 14] },
  inseamCm: { slim: [-2, 4], regular: [-2, 6], oversized: [-2, 8] },
};
const LABEL = { chestCm: "دور سینه", waistCm: "دور کمر", hipsCm: "دور باسن", shouldersCm: "عرض شانه", inseamCm: "طول داخل پا" } as const;

const TOP_DIMS = ["chestCm", "shouldersCm"] as const;
const BOTTOM_DIMS = ["waistCm", "hipsCm", "inseamCm"] as const;

const LETTERS = ["S", "M", "L", "XL", "XXL"];
const WAISTS = [28, 30, 32, 34, 36, 38];
const letterByChest = (c: number) => (c < 96 ? "S" : c < 104 ? "M" : c < 112 ? "L" : c < 120 ? "XL" : "XXL");
const letterByShoulders = (s: number) => (s < 42 ? "S" : s < 45 ? "M" : s < 48 ? "L" : s < 51 ? "XL" : "XXL");
const nearestWaist = (inch: number) => WAISTS.reduce((a, b) => (Math.abs(b - inch) < Math.abs(a - inch) ? b : a));

export type SizeEstimate = { kind: SizeKind; size: string; alternatives: string[]; basis: string[]; approximate: true };

/**
 * Generic estimate (no product chart). Top: chest (and shoulders as a cross-check). Bottom: waist and hips — the larger of the two
 * wins, because trousers must fit the bigger dimension. Oversized fit adds the next size up as an alternative.
 */
export function estimateSizes(m: Measurements, fit?: FitPreference): SizeEstimate[] {
  const out: SizeEstimate[] = [];
  if (m.chestCm !== undefined || m.shouldersCm !== undefined) {
    const byChest = m.chestCm !== undefined ? letterByChest(m.chestCm) : undefined;
    const byShoulders = m.shouldersCm !== undefined ? letterByShoulders(m.shouldersCm) : undefined;
    const cands = [byChest, byShoulders].filter((x): x is string => !!x);
    const idx = cands.map((c) => LETTERS.indexOf(c));
    const primary = byChest ?? byShoulders!;
    const alt = new Set<string>();
    if (byChest && byShoulders && byChest !== byShoulders) alt.add(LETTERS[Math.max(...idx)] === primary ? LETTERS[Math.min(...idx)] : LETTERS[Math.max(...idx)]);
    if (fit === "oversized" && LETTERS.indexOf(primary) < LETTERS.length - 1) alt.add(LETTERS[LETTERS.indexOf(primary) + 1]);
    alt.delete(primary);
    out.push({ kind: "top", size: primary, alternatives: [...alt], basis: [m.chestCm !== undefined && "دور سینه", m.shouldersCm !== undefined && "عرض شانه"].filter(Boolean) as string[], approximate: true });
  }
  if (m.waistCm !== undefined || m.hipsCm !== undefined) {
    const byWaist = m.waistCm !== undefined ? nearestWaist(m.waistCm / 2.54) : undefined;
    // hip circumference -> nominal waist size: typical trousers have ~14 cm more hip than waist
    const byHips = m.hipsCm !== undefined ? nearestWaist((m.hipsCm - 14) / 2.54) : undefined;
    const sizes = [byWaist, byHips].filter((x): x is number => x !== undefined);
    const primary = Math.max(...sizes);
    const alt = new Set<string>();
    if (byWaist !== undefined && byHips !== undefined && byWaist !== byHips) alt.add(String(Math.min(byWaist, byHips)));
    if (fit === "oversized") { const up = WAISTS[WAISTS.indexOf(primary) + 1]; if (up) alt.add(String(up)); }
    alt.delete(String(primary));
    out.push({ kind: "bottom", size: String(primary), alternatives: [...alt], basis: [m.waistCm !== undefined && "دور کمر", m.hipsCm !== undefined && "دور باسن"].filter(Boolean) as string[], approximate: true });
  }
  return out;
}

/** Sizes that can really be bought now. Database products: variants with stock. Demo/local products: the listed sizes (stock per size is not tracked). */
export function sellableSizes(p: LiveProduct): string[] {
  if (p.variants) return [...new Set(p.variants.filter((v) => v.available > 0).map((v) => v.size))];
  return [...p.sizes];
}

function pickVariant(p: LiveProduct, size: string, preferColors: string[]): { id?: string; color?: string } {
  if (!p.variants) return {};
  const options = p.variants.filter((v) => v.available > 0 && v.size.toUpperCase() === size.toUpperCase());
  const liked = options.find((v) => preferColors.some((c) => v.color.toLowerCase().includes(c)));
  const v = liked ?? options[0];
  return v ? { id: v.id, color: v.color } : {};
}

const inRange = (d: number, [lo, hi]: [number, number]) => d >= lo && d <= hi;
const distance = (d: number, [lo, hi]: [number, number]) => (d < lo ? lo - d : d > hi ? d - hi : 0);

function verifyWithChart(p: ChartedProduct, chart: SizeChart, m: Measurements, fit: FitPreference, preferColors: string[], heightCm?: number): SizeAssessment | null {
  const kind = sizeKindOf(p.category, p.sizes);
  const dims = kind === "top" ? TOP_DIMS : kind === "bottom" ? BOTTOM_DIMS : null;
  if (!dims) return null;
  const usable = dims.filter((d) => m[d] !== undefined);
  if (!usable.length) return null;
  const sellable = new Set(sellableSizes(p).map((s) => s.toUpperCase()));
  type Cand = { size: string; ok: boolean; miss: number; checked: string[]; length?: number };
  const rows: Cand[] = [];
  for (const [size, row] of Object.entries(chart)) {
    const checked: string[] = [];
    let miss = 0;
    let ok = true;
    for (const d of usable) {
      const g = row[d];
      if (g === undefined) continue;
      checked.push(LABEL[d]);
      const diff = g - (m[d] as number);
      const r = EASE[d][fit];
      if (!inRange(diff, r)) { ok = false; miss += distance(diff, r); }
    }
    if (!checked.length) continue; // this size has no comparable measurement: nothing to verify
    rows.push({ size, ok, miss, checked, length: row.lengthCm });
  }
  if (!rows.length) return null;
  const buyable = rows.filter((r) => sellable.has(r.size));
  const fitting = buyable.filter((r) => r.ok).sort((a, b) => b.checked.length - a.checked.length);
  if (!fitting.length) {
    const wouldFit = rows.filter((r) => r.ok);
    return {
      status: "no-fit", alternatives: [], checked: rows[0].checked,
      note: wouldFit.length
        ? `طبق جدول سایز محصول، سایز ${wouldFit.map((r) => r.size).join("، ")} با اندازه‌هایت می‌خواند ولی فعلاً موجود نیست.`
        : "طبق جدول سایز محصول، هیچ سایزی با اندازه‌هایت و برش مورد نظرت هماهنگ نیست.",
    };
  }
  const best = fitting[0];
  const v = pickVariant(p, best.size, preferColors);
  return {
    status: "verified", size: best.size, alternatives: fitting.slice(1).map((r) => r.size), checked: best.checked,
    note: `سایز ${best.size} موجود است و طبق جدول سایز همین محصول با ${best.checked.join(" و ")} تو هماهنگ است (بررسی نشده: سایر اندازه‌ها).`,
    variantId: v.id, variantColor: v.color,
    lengthCm: heightCm !== undefined ? best.length : undefined,
  };
}

/** Size assessment of one product for one profile. */
export function assessSize(p: ChartedProduct, m: Measurements, fit: FitPreference | undefined, preferColors: string[] = [], heightCm?: number): SizeAssessment {
  const kind = sizeKindOf(p.category, p.sizes);
  const wantedFit: FitPreference = fit ?? productFit(p) ?? "regular";
  const chart = readSizeChart(p);
  if (chart) {
    const v = verifyWithChart(p, chart, m, wantedFit, preferColors, heightCm);
    if (v) return v;
  }
  const est = kind ? estimateSizes(m, fit).find((e) => e.kind === kind) : undefined;
  if (!est) {
    return { status: "none", alternatives: [], checked: [], note: kind === "shoes" ? "برای پیشنهاد سایز کفش اندازه‌ی پا لازم است (این مشاور آن را نمی‌گیرد)." : "برای پیشنهاد سایز، اندازه‌ی مرتبط را وارد نکرده‌ای." };
  }
  const sellable = sellableSizes(p);
  const matches = [est.size, ...est.alternatives].filter((s) => sizeMatches(s, sellable, kind!));
  const reason = chart ? "جدول سایز این محصول اندازه‌ی مرتبط با ورودی‌هایت را ندارد" : "این محصول جدول سایز ندارد";
  if (!matches.length) {
    return { status: "none", alternatives: [], checked: est.basis, unavailableEstimate: est.size, note: `${reason}؛ سایز تخمینی ${est.size} (بر اساس ${est.basis.join(" و ")}) در سایزهای موجود نیست، پس سایز دیگری را با جدول/توضیح محصول بسنج.` };
  }
  const size = sellable.find((s) => sizeMatches(est.size, [s], kind!)) ?? sellable.find((s) => sizeMatches(matches[0], [s], kind!))!;
  const v = pickVariant(p, size, preferColors);
  return {
    status: "estimated", size, alternatives: [], checked: est.basis,
    note: `سایز ${size} تقریبی است (بر اساس ${est.basis.join(" و ")}؛ ${reason}). پیش از خرید اندازه‌ی لباس را بسنج.`,
    variantId: v.id, variantColor: v.color,
  };
}
