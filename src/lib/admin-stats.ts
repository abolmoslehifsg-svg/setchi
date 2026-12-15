"use client";

import { newId } from "./id";
import { readJson, writeJson } from "./storage";

export type PriceChangeRecord = {
  id: string;
  productId: string;
  nameFa: string;
  from: number;
  to: number;
  delta: number;
  source: "manual" | "discount" | "increase" | "clear-discount" | "csv";
  at: number;
};

export type SaleRecord = {
  id: string;
  productId: string;
  nameFa: string;
  price: number;
  at: number;
};

export const STATS_KEYS = { price: "setchi_price_changes_v1", sales: "setchi_sales_v1", visits: "setchi_visits_v1", visitLog: "setchi_visit_log_v1" } as const;
const PRICE_KEY = STATS_KEYS.price;
const SALES_KEY = STATS_KEYS.sales;
const VISITS_KEY = STATS_KEYS.visits;
const VISIT_LOG_KEY = STATS_KEYS.visitLog;

export function recordPriceChange(input: {
  productId: string;
  nameFa: string;
  from: number;
  to: number;
  source: PriceChangeRecord["source"];
}) {
  const list = readJson<PriceChangeRecord[]>(PRICE_KEY, []);
  const row: PriceChangeRecord = {
    id: newId("pc"),
    productId: input.productId,
    nameFa: input.nameFa,
    from: input.from,
    to: input.to,
    delta: input.to - input.from,
    source: input.source,
    at: Date.now(),
  };
  writeJson(PRICE_KEY, [row, ...list].slice(0, 200));
}

export function getPriceChanges(limit = 40): PriceChangeRecord[] {
  return readJson<PriceChangeRecord[]>(PRICE_KEY, []).slice(0, limit);
}

export function clearPriceChanges() {
  writeJson(PRICE_KEY, []);
}

export function recordSale(productId: string, nameFa: string, price: number) {
  const list = readJson<SaleRecord[]>(SALES_KEY, []);
  const row: SaleRecord = {
    id: newId("s"),
    productId,
    nameFa,
    price,
    at: Date.now(),
  };
  writeJson(SALES_KEY, [row, ...list].slice(0, 500));
}

export function getSales(limit = 50): SaleRecord[] {
  return readJson<SaleRecord[]>(SALES_KEY, []).slice(0, limit);
}

export function recordVisit() {
  const n = readJson<number>(VISITS_KEY, 0) + 1;
  writeJson(VISITS_KEY, n);
  const log = readJson<number[]>(VISIT_LOG_KEY, []);
  writeJson(VISIT_LOG_KEY, [Date.now(), ...log].slice(0, 500));
  return n;
}

export function getVisitCount(): number {
  return readJson<number>(VISITS_KEY, 0);
}

/** Approximate "active" sessions in the last 24h from visit timestamps. */
export function getActiveApprox(): number {
  const day = Date.now() - 24 * 60 * 60 * 1000;
  const log = readJson<number[]>(VISIT_LOG_KEY, []);
  return log.filter((t) => typeof t === "number" && t >= day).length;
}

export function getSalesSummary() {
  const sales = getSales(500);
  const revenue = sales.reduce((s, x) => s + x.price, 0);
  const byProduct: Record<string, { nameFa: string; count: number; total: number }> = {};
  for (const s of sales) {
    const cur = byProduct[s.productId] || { nameFa: s.nameFa, count: 0, total: 0 };
    cur.count += 1;
    cur.total += s.price;
    byProduct[s.productId] = cur;
  }
  const top = Object.values(byProduct).sort((a, b) => b.count - a.count);
  return {
    totalSales: sales.length,
    revenue,
    recent: sales.slice(0, 15).map((s) => ({
      nameFa: s.nameFa,
      price: s.price,
      at: s.at,
    })),
    top,
  };
}
