/**
 * Product CSV -> normalized rows (pure; nothing is stored here).
 * Delimiter: comma, semicolon or tab; quoted fields may contain delimiters/newlines/"" quotes; sizes/colours in one cell
 * may use ; , or spaces. Persisting is done by `importProductRows` (admin-products-client) through the database RPC.
 */
import { parseCsv } from "@/lib/csv";
import { MAX_PRICE_TOMAN } from "@/lib/money";
import { parseIntLoose } from "@/lib/numbers";
import { parseSizes } from "@/lib/sizes";
import { parseList } from "@/lib/text-list";

export type CsvProductRow = {
  line: number;
  /** `id` / `sku` / `کد` column, when present */
  fileId: string;
  titleFa: string;
  /** raw category cell (matched to a DB category by slug or Persian name by the caller) */
  categoryText: string;
  priceToman: number;
  /** null = the cell was empty or the column absent (keep the current stock) */
  stock: number | null;
  sizes: string[];
  colors: string[];
  /** identity for re-imports: Persian name + category, ignoring case, spacing and Arabic letter variants */
  key: string;
};
export type CsvParseResult = { rows: CsvProductRow[]; rejected: string[] };

export function csvKey(titleFa: string, category: string): string {
  const n = titleFa.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " ").trim().toLowerCase();
  return `${n}|${category.trim().toLowerCase()}`;
}

export function parseProductCsv(text: string): CsvParseResult {
  const { records } = parseCsv(text);
  if (records.length < 2) return { rows: [], rejected: [] };
  const headers = records[0].cells.map((h) => h.toLowerCase());
  const col = (names: string[]) => headers.findIndex((h) => names.some((n) => h.includes(n)));
  const iId = headers.findIndex((h) => h === "id" || h === "sku" || h === "کد");
  const iNameFa = col(["namefa", "name_fa", "نام"]);
  // plain "name" column — must not be the Persian-name column ("nameFa" also contains "name")
  const iName = headers.findIndex((h, idx) => idx !== iNameFa && (h.includes("name") || h.includes("عنوان")));
  const iCat = col(["category", "دسته", "cat"]);
  const iPrice = col(["price", "قیمت"]);
  const iStock = col(["stock", "موجودی", "inventory", "qty", "quantity"]);
  const iSizes = col(["sizes", "سایز"]);
  const iColors = col(["colors", "رنگ"]);

  const rows: CsvProductRow[] = [];
  const rejected: string[] = [];
  const seen = new Map<string, number>();
  for (const rec of records.slice(1)) {
    const c = rec.cells;
    const at = `ردیف ${rec.line}`;
    const titleFa = ((iNameFa >= 0 ? c[iNameFa] : "") || (iName >= 0 ? c[iName] : "") || "").trim();
    if (!titleFa) { rejected.push(`${at}: نام خالی`); continue; }
    const rawPrice = iPrice >= 0 ? c[iPrice] ?? "" : "";
    const priceToman = parseIntLoose(rawPrice, -1);
    if (!rawPrice.trim() || priceToman <= 0 || priceToman > MAX_PRICE_TOMAN) { rejected.push(`${at}: قیمت نامعتبر`); continue; }
    const rawStock = iStock >= 0 ? (c[iStock] ?? "").trim() : "";
    const stock = rawStock === "" ? null : parseIntLoose(rawStock, -1);
    if (stock !== null && (stock < 0 || stock > 1_000_000)) { rejected.push(`${at}: موجودی نامعتبر`); continue; }
    const categoryText = ((iCat >= 0 ? c[iCat] : "") || "").trim();
    const fileId = iId >= 0 ? (c[iId] ?? "").trim() : "";
    const key = csvKey(titleFa, categoryText);
    const identity = fileId || key;
    const first = seen.get(identity);
    if (first !== undefined) { rejected.push(`${at}: تکراری (همان محصول در ردیف ${first})`); continue; }
    seen.set(identity, rec.line);
    rows.push({
      line: rec.line, fileId, titleFa, categoryText, priceToman, stock,
      sizes: iSizes >= 0 ? parseSizes(c[iSizes] ?? "") : [],
      colors: iColors >= 0 ? parseList(c[iColors] ?? "") : [],
      key,
    });
  }
  return { rows, rejected };
}
