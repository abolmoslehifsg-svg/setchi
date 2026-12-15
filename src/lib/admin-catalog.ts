"use client";

import { FALLBACK_IMAGE, products as baseProducts } from "@/data/products";
import { CATALOG_STORAGE_KEY, CATALOG_UPDATED_EVENT } from "@/lib/catalog-storage";
import { newId } from "@/lib/id";
import { parseCsv } from "@/lib/csv";
import { MAX_PRICE_TOMAN } from "@/lib/money";
import { parseIntLoose } from "@/lib/numbers";
import { parseSizes } from "@/lib/sizes";
import { parseList } from "@/lib/text-list";
import { emit, readJson, removeKey, writeJson } from "@/lib/storage";
import { findCategoryByText } from "@/lib/categories";
import { Product, ProductCategory, ProductStatus } from "@/types";
import { recordPriceChange, recordSale } from "./admin-stats";

export type CatalogProduct = Product & {
  stock: number;
  originalPrice?: number;
  status?: ProductStatus;
};

export type NewProductInput = Omit<CatalogProduct, "id" | "inStock" | "status"> & {
  id?: string;
  status?: ProductStatus;
};

export class CatalogStorageError extends Error {}

const DEFAULT_STOCK = 10;
/** sessionStorage key holding the rows rejected by the last CSV import. */
export const CSV_REJECTS_KEY = "setchi_csv_import_rejects";

function fromBase(): CatalogProduct[] {
  return baseProducts.map((p) => ({
    ...p,
    stock: p.inStock === false ? 0 : DEFAULT_STOCK,
    inStock: p.inStock !== false,
    status: p.status ?? "open",
  }));
}

export function loadCatalog(): CatalogProduct[] {
  const stored = readJson<unknown>(CATALOG_STORAGE_KEY, null);
  // empty array = intentional clear (do not fall back to seed)
  if (!Array.isArray(stored)) return fromBase();
  return (stored as CatalogProduct[]).map((p) => {
    // a stored negative / NaN stock can only be corruption or a bad edit: treat it as sold out, never as "orderable"
    const stock =
      typeof p.stock === "number"
        ? Number.isFinite(p.stock) ? Math.max(0, Math.trunc(p.stock)) : 0
        : p.inStock === false ? 0 : DEFAULT_STOCK;
    return {
      ...p,
      stock,
      inStock: stock > 0,
      status: p.status ?? "open",
      sizes: Array.isArray(p.sizes) ? p.sizes : [],
      colors: Array.isArray(p.colors) ? p.colors : [],
    };
  });
}

function saveCatalog(items: CatalogProduct[]) {
  const ok = writeJson(
    CATALOG_STORAGE_KEY,
    items.map((p) => ({ ...p, inStock: p.stock > 0 }))
  );
  if (!ok) throw new CatalogStorageError("فضای مرورگر پر است؛ عکس‌ها را کم‌حجم‌تر کنید.");
  emit(CATALOG_UPDATED_EVENT);
}

export const hasRealImage = (p: Pick<Product, "images">) =>
  Boolean(p.images?.length && p.images[0] && p.images[0] !== FALLBACK_IMAGE);

export function publishIssues(p: CatalogProduct): { blocking: string[]; warnings: string[] } {
  const blocking: string[] = [];
  const warnings: string[] = [];
  if (!p.nameFa?.trim()) blocking.push("نام فارسی لازم است");
  if (!(p.price > 0)) blocking.push("قیمت باید بزرگ‌تر از صفر باشد");
  if (!p.images?.length || !hasRealImage(p)) warnings.push("عکس واقعی توصیه می‌شود");
  const needsVariant = p.category !== "accessories";
  if (needsVariant) {
    if (!p.sizes?.length) blocking.push("حداقل یک سایز لازم است");
    if (!p.colors?.length) blocking.push("حداقل یک رنگ لازم است");
  } else {
    if (!p.sizes?.length) warnings.push("سایز تعریف نشده (اکسسوری)");
    if (!p.colors?.length) warnings.push("رنگ تعریف نشده");
  }
  if ((p.stock ?? 0) <= 0) warnings.push("موجودی صفر است");
  return { blocking, warnings };
}

export function addProduct(data: NewProductInput): CatalogProduct[] {
  const list = loadCatalog();
  const stock = data.stock ?? DEFAULT_STOCK;
  const item: CatalogProduct = {
    id: data.id || newId("p"),
    name: data.name,
    nameFa: data.nameFa,
    description: data.description || "",
    descriptionFa: data.descriptionFa || "",
    category: data.category,
    price: data.price,
    sizes: data.sizes?.length ? data.sizes : [],
    colors: data.colors?.length ? data.colors : [],
    images: data.images?.length ? data.images : [FALLBACK_IMAGE],
    tags: data.tags || [],
    stock,
    originalPrice: data.originalPrice,
    inStock: stock > 0,
    status: data.status ?? "open",
  };
  const next = [item, ...list];
  saveCatalog(next);
  return next;
}

export function updateProduct(id: string, patch: Partial<CatalogProduct>) {
  const list = loadCatalog().map((p) => {
    if (p.id !== id) return p;
    if (typeof patch.price === "number" && patch.price !== p.price) {
      recordPriceChange({
        productId: p.id,
        nameFa: p.nameFa,
        from: p.price,
        to: patch.price,
        source: "manual",
      });
    }
    const merged = { ...p, ...patch };
    if (typeof merged.stock === "number") merged.inStock = merged.stock > 0;
    return merged;
  });
  saveCatalog(list);
  return list;
}

export function removeProduct(id: string) {
  const list = loadCatalog().filter((p) => p.id !== id);
  saveCatalog(list);
  return list;
}

export function sellOne(id: string) {
  const cur = loadCatalog().find((p) => p.id === id);
  if (!cur || cur.stock <= 0) return loadCatalog();
  recordSale(cur.id, cur.nameFa, cur.price);
  return updateProduct(id, { stock: Math.max(0, cur.stock - 1) });
}

export function applyCategoryDiscount(
  category: ProductCategory | "all",
  percent: number
) {
  const pct = Math.min(90, Math.max(0, percent));
  const list = loadCatalog().map((p) => {
    if (category !== "all" && p.category !== category) return p;
    const base = p.originalPrice ?? p.price;
    const next = Math.round(base * (1 - pct / 100));
    if (next !== p.price) {
      recordPriceChange({
        productId: p.id,
        nameFa: p.nameFa,
        from: p.price,
        to: next,
        source: "discount",
      });
    }
    return { ...p, originalPrice: base, price: next };
  });
  saveCatalog(list);
  return list;
}

export function clearCategoryDiscount(category: ProductCategory | "all") {
  const list = loadCatalog().map((p) => {
    if (category !== "all" && p.category !== category) return p;
    if (p.originalPrice == null) return p;
    if (p.originalPrice !== p.price) {
      recordPriceChange({
        productId: p.id,
        nameFa: p.nameFa,
        from: p.price,
        to: p.originalPrice,
        source: "clear-discount",
      });
    }
    return { ...p, price: p.originalPrice, originalPrice: undefined };
  });
  saveCatalog(list);
  return list;
}

export function applyCategoryPriceIncrease(
  category: ProductCategory | "all",
  percent: number
) {
  const pct = Math.min(200, Math.max(0, percent));
  const list = loadCatalog().map((p) => {
    if (category !== "all" && p.category !== category) return p;
    const base = p.originalPrice ?? p.price;
    const nextBase = Math.round(base * (1 + pct / 100));
    const hasDiscount = p.originalPrice != null && p.originalPrice !== p.price;
    const nextPrice = hasDiscount
      ? Math.round(nextBase * (p.price / p.originalPrice!))
      : nextBase;
    if (nextPrice !== p.price) {
      recordPriceChange({
        productId: p.id,
        nameFa: p.nameFa,
        from: p.price,
        to: nextPrice,
        source: "increase",
      });
    }
    return {
      ...p,
      price: nextPrice,
      originalPrice: hasDiscount ? nextBase : undefined,
    };
  });
  saveCatalog(list);
  return list;
}

export function resetCatalogToBase() {
  const list = fromBase();
  saveCatalog(list);
  return list;
}

function normalizeCategory(raw: string): ProductCategory {
  const found = findCategoryByText(raw);
  if (found) return found.id;
  const s = raw.toLowerCase().trim();
  if (!s) return "accessories";
  return s.replace(/\s+/g, "-").slice(0, 48) || "accessories";
}

export type CsvImportResult = {
  list: CatalogProduct[];
  /** new draft products created */
  added: number;
  /** existing products changed by the file (price, stock, sizes or colours differed) */
  updated: number;
  /** rows that matched an existing product and changed nothing */
  skipped: number;
  /** every rejected row, in file order — not truncated */
  rejected: string[];
};

/** Identity of a product for re-imports: Persian name + category, ignoring case, spacing and Arabic letter variants. */
function csvKey(nameFa: string, category: string): string {
  const n = nameFa
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return `${n}|${category}`;
}

/** Deterministic id for a CSV-created product, so deleting and re-importing never yields a different id. */
function csvProductId(key: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < key.length; i++) {
    h1 = Math.imul(h1 ^ key.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 + key.charCodeAt(i), 0x85ebca6b) >>> 0;
  }
  return `csv-${h1.toString(36)}${h2.toString(36)}`;
}

const sameList = (a: readonly string[] = [], b: readonly string[] = []) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

export function importCsvMerge(text: string): CatalogProduct[] {
  return importCsvDetailed(text).list;
}

/**
 * Imports products from CSV (comma, semicolon or tab separated; quoted fields may contain
 * delimiters, newlines and "" quotes; sizes/colours inside one cell may use ; , or spaces).
 *
 * Matching (stable across re-imports): an optional `id` column first; otherwise Persian name + category.
 * - match, something differs  -> only price, stock, sizes, colours are updated, and only for columns
 *   present with a non-empty cell (manual edits to name, description, images, status, tags are kept);
 *   the product keeps its id. Counted as `updated`.
 * - match, nothing differs    -> `skipped`.
 * - no match                  -> new draft with a deterministic id (`id` column value if given). Counted as `added`.
 * - invalid / repeated rows   -> `rejected`, with the file line number.
 */
export function importCsvDetailed(text: string): CsvImportResult {
  const { records } = parseCsv(text);
  if (records.length < 2) return { list: loadCatalog(), added: 0, updated: 0, skipped: 0, rejected: [] };

  const headers = records[0].cells.map((h) => h.toLowerCase());
  const col = (names: string[]) => headers.findIndex((h) => names.some((n) => h.includes(n)));

  const iId = headers.findIndex((h) => h === "id" || h === "sku" || h === "کد");
  const iNameFa = col(["namefa", "name_fa", "نام"]);
  // plain "name" column — must not be the Persian-name column ("nameFa" also contains "name")
  const iName = headers.findIndex(
    (h, idx) => idx !== iNameFa && (h.includes("name") || h.includes("عنوان"))
  );
  const iCat = col(["category", "دسته", "cat"]);
  const iPrice = col(["price", "قیمت"]);
  const iStock = col(["stock", "موجودی", "inventory", "qty", "quantity"]);
  const iSizes = col(["sizes", "سایز"]);
  const iColors = col(["colors", "رنگ"]);

  const rejected: string[] = [];
  let list = loadCatalog();
  let added = 0;
  let updated = 0;
  let skipped = 0;
  const indexOfId = new Map<string, number>(list.map((p, idx) => [p.id, idx]));
  const indexOfKey = new Map<string, number>(list.map((p, idx) => [csvKey(p.nameFa, p.category), idx]));
  const seenInFile = new Map<string, number>();

  for (const rec of records.slice(1)) {
    const cols = rec.cells;
    const at = `ردیف ${rec.line}`;
    const nameFa = ((iNameFa >= 0 ? cols[iNameFa] : "") || (iName >= 0 ? cols[iName] : "") || "").trim();
    if (!nameFa) {
      rejected.push(`${at}: نام خالی`);
      continue;
    }
    const name = ((iName >= 0 ? cols[iName] : "") || nameFa).trim();
    const rawPrice = iPrice >= 0 ? cols[iPrice] ?? "" : "";
    const price = parseIntLoose(rawPrice, -1);
    if (!rawPrice.trim() || price <= 0 || price > MAX_PRICE_TOMAN) {
      rejected.push(`${at}: قیمت نامعتبر`);
      continue;
    }
    const rawStock = iStock >= 0 ? (cols[iStock] ?? "").trim() : "";
    const hasStockCell = rawStock !== "";
    const stock = hasStockCell ? parseIntLoose(rawStock, -1) : 0;
    if (hasStockCell && stock < 0) {
      rejected.push(`${at}: موجودی نامعتبر`);
      continue;
    }
    const category = normalizeCategory((iCat >= 0 ? cols[iCat] : "") || "oversized-tshirt");
    const sizes = iSizes >= 0 ? parseSizes(cols[iSizes] ?? "") : [];
    const colors = iColors >= 0 ? parseList(cols[iColors] ?? "") : [];
    const fileId = iId >= 0 ? (cols[iId] ?? "").trim() : "";

    const key = csvKey(nameFa, category);
    const identity = fileId || key;
    const firstRow = seenInFile.get(identity);
    if (firstRow !== undefined) {
      rejected.push(`${at}: تکراری (همان محصول در ردیف ${firstRow})`);
      continue;
    }
    seenInFile.set(identity, rec.line);

    const existingIdx = (fileId ? indexOfId.get(fileId) : undefined) ?? indexOfKey.get(key);
    if (existingIdx !== undefined) {
      const cur = list[existingIdx];
      const nextStock = hasStockCell ? stock : cur.stock;
      const nextSizes = sizes.length ? sizes : cur.sizes;
      const nextColors = colors.length ? colors : cur.colors;
      if (
        cur.price === price &&
        cur.stock === nextStock &&
        sameList(cur.sizes, nextSizes) &&
        sameList(cur.colors, nextColors)
      ) {
        skipped++;
        continue;
      }
      if (cur.price !== price) {
        recordPriceChange({ productId: cur.id, nameFa: cur.nameFa, from: cur.price, to: price, source: "csv" });
      }
      list = list.map((p, idx) =>
        idx === existingIdx
          ? {
              ...p,
              price,
              // a price change from CSV replaces any old "was" price so the discount badge cannot go stale
              originalPrice: cur.price !== price ? undefined : p.originalPrice,
              stock: nextStock,
              inStock: nextStock > 0,
              sizes: nextSizes,
              colors: nextColors,
            }
          : p
      );
      updated++;
      continue;
    }

    const id = fileId || csvProductId(key);
    if (indexOfId.has(id)) {
      rejected.push(`${at}: شناسه «${id}» برای محصول دیگری استفاده شده است`);
      continue;
    }
    list = [
      {
        id,
        name,
        nameFa,
        description: "",
        descriptionFa: "",
        category,
        price,
        stock,
        sizes,
        colors,
        images: [FALLBACK_IMAGE],
        tags: [],
        status: "draft",
        inStock: stock > 0,
      },
      ...list,
    ];
    added++;
    // the new product sits at index 0: every stored index moved by one
    for (const m of [indexOfId, indexOfKey]) for (const [k, v] of m) m.set(k, v + 1);
    indexOfId.set(id, 0);
    indexOfKey.set(key, 0);
  }

  saveCatalog(list);
  if (rejected.length) writeJson(CSV_REJECTS_KEY, rejected, "session");
  else removeKey(CSV_REJECTS_KEY, "session");
  return { list, added, updated, skipped, rejected };
}

