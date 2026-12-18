/**
 * Admin product management — pure model (no I/O, no browser APIs).
 *
 * UI money is toman, the database stores IRR; the ONLY conversion is `tomanToIrr`/`irrToToman` from money.ts.
 * The database (RPC `admin_save_product`) re-validates everything below; these checks only give fast feedback.
 */
import { FALLBACK_IMAGE } from "@/data/products";
import { MAX_PRICE_TOMAN, irrToToman, parseIrr, toman, tomanToIrr } from "@/lib/money";
import { NO_COLOR, NO_SIZE } from "@/lib/variants";

/**
 * UI status vocabulary <-> DB `product_status`. draft/open/closed are the old panel's words; `pending_review` and `rejected`
 * exist in the database and are kept 1:1, so editing a product can never silently change its status.
 */
export type UiStatus = "draft" | "open" | "closed" | "pending_review" | "rejected";
export type DbStatus = "draft" | "pending_review" | "active" | "inactive" | "rejected";
export const STATUS_LABEL: Record<UiStatus, string> = { draft: "پیش‌نویس", open: "منتشرشده", closed: "بسته", pending_review: "در انتظار بررسی", rejected: "ردشده" };

export const uiToDbStatus = (s: UiStatus): DbStatus =>
  s === "open" ? "active" : s === "closed" ? "inactive" : s; // draft, pending_review, rejected map to themselves
export const dbToUiStatus = (s: string): UiStatus =>
  s === "active" ? "open" : s === "draft" || s === "pending_review" || s === "rejected" ? s : "closed";

export const LIMITS = {
  titleMin: 2, titleMax: 120, descriptionMax: 2000, maxTags: 20, tagMax: 40,
  maxVariants: 100, sizeMax: 20, colorMax: 30, maxQuantity: 1_000_000, maxImages: 8,
  imageMaxBytes: 2 * 1024 * 1024,
} as const;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const IMAGE_BUCKET = "product-images";

export type AdminVariant = {
  /** product_variants.id; absent for variants that are not saved yet */
  id?: string;
  size: string;
  color: string;
  priceToman: number;
  compareAtToman: number | null;
  quantity: number;
  /** reserved by unpaid orders (read-only information) */
  reserved: number;
  active: boolean;
};
export type AdminImage = { url: string; storagePath: string | null };
export type AdminProduct = {
  id: string;
  sellerId: string;
  sellerName: string;
  sellerStatus: string;
  categorySlug: string | null;
  categoryName: string;
  titleFa: string;
  title: string;
  descriptionFa: string;
  status: UiStatus;
  dbStatus: string;
  tags: string[];
  images: AdminImage[];
  variants: AdminVariant[];
  createdAt: string;
};

type Row = Record<string, unknown>;
const asArray = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : v && typeof v === "object" ? [v as Row] : []);
const asObject = (v: unknown): Row | null => (Array.isArray(v) ? ((v[0] as Row) ?? null) : v && typeof v === "object" ? (v as Row) : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Columns the admin list reads (RLS gives admins every row; stock numbers are visible to admins only). */
export const ADMIN_PRODUCT_SELECT = [
  "id,seller_id,title,title_fa,description,description_fa,status,tags,created_at",
  "seller:sellers(id,shop_name,status)",
  "category:categories(slug,name_fa)",
  "product_images(url,storage_path,sort_order)",
  "product_variants(id,size,color,price,compare_at_price,is_active,inventory(quantity,reserved))",
].join(",");

/** Maps DB rows to the admin model. A row that cannot be shown exactly is reported in `skipped`, never silently altered. */
export function mapAdminProducts(rows: unknown): { products: AdminProduct[]; skipped: { productId: string; reason: string }[] } {
  const products: AdminProduct[] = [];
  const skipped: { productId: string; reason: string }[] = [];
  for (const r of asArray(rows)) {
    const id = str(r.id);
    if (!id) continue;
    try {
      const seller = asObject(r.seller ?? r.sellers);
      const cat = asObject(r.category);
      const variants: AdminVariant[] = asArray(r.product_variants).map((v) => {
        const inv = asObject(v.inventory);
        const cmp = v.compare_at_price;
        return {
          id: str(v.id) || undefined,
          size: str(v.size),
          color: str(v.color),
          priceToman: irrToToman(parseIrr(v.price as number | string)),
          compareAtToman: cmp === null || cmp === undefined ? null : irrToToman(parseIrr(cmp as number | string)),
          quantity: Math.max(0, Number(inv?.quantity ?? 0) || 0),
          reserved: Math.max(0, Number(inv?.reserved ?? 0) || 0),
          active: v.is_active === true,
        };
      });
      const images = asArray(r.product_images)
        .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
        .map((i) => ({ url: str(i.url), storagePath: str(i.storage_path) || null }))
        .filter((i) => i.url);
      products.push({
        id,
        sellerId: str(r.seller_id) || str(seller?.id),
        sellerName: str(seller?.shop_name),
        sellerStatus: str(seller?.status),
        categorySlug: str(cat?.slug) || null,
        categoryName: str(cat?.name_fa),
        titleFa: str(r.title_fa) || str(r.title),
        title: str(r.title),
        descriptionFa: str(r.description_fa) || str(r.description),
        status: dbToUiStatus(str(r.status)),
        dbStatus: str(r.status),
        tags: Array.isArray(r.tags) ? (r.tags as unknown[]).filter((t): t is string => typeof t === "string") : [],
        images,
        variants,
        createdAt: str(r.created_at),
      });
    } catch {
      skipped.push({ productId: id, reason: "قیمت این محصول در دیتابیس یک مبلغ کامل تومانی نیست" });
    }
  }
  return { products, skipped };
}

// ---------- form -> payload ----------

export type ImageInput =
  | { kind: "existing"; url: string; storagePath: string | null }
  | { kind: "new"; blob: Blob; mime: string; name?: string };

export type VariantInput = {
  id?: string;
  size: string;
  color: string;
  priceToman: number;
  compareAtToman?: number | null;
  quantity: number;
  active?: boolean;
};
export type ProductInput = {
  /** present when editing; the client generates one for a new product (it doubles as the idempotency key) */
  id?: string;
  sellerId: string;
  categorySlug?: string | null;
  titleFa: string;
  descriptionFa?: string;
  status: UiStatus;
  tags?: string[];
  images: ImageInput[];
  variants: VariantInput[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string) => UUID.test(v);
const isMoneyToman = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 1 && n <= MAX_PRICE_TOMAN;

/** First problem found (Persian) or null. Mirrors the server rules; the server stays authoritative. */
export function validateProductInput(p: ProductInput): string | null {
  const title = p.titleFa.trim();
  if (title.length < LIMITS.titleMin) return "نام محصول را وارد کن (حداقل ۲ نویسه).";
  if (title.length > LIMITS.titleMax) return "نام محصول بیش از حد بلند است.";
  if ((p.descriptionFa ?? "").length > LIMITS.descriptionMax) return "توضیحات بیش از حد بلند است.";
  if (!isUuid(p.sellerId)) return "فروشنده را انتخاب کن.";
  if (p.id !== undefined && !isUuid(p.id)) return "شناسه‌ی محصول نامعتبر است.";
  if (!(Object.keys(STATUS_LABEL) as string[]).includes(p.status)) return "وضعیت نامعتبر است.";
  const tags = p.tags ?? [];
  if (tags.length > LIMITS.maxTags || tags.some((t) => !t.trim() || t.length > LIMITS.tagMax)) return "برچسب‌ها نامعتبرند.";
  if (!p.variants.length) return "حداقل یک واریانت (سایز/رنگ/قیمت) لازم است.";
  if (p.variants.length > LIMITS.maxVariants) return "تعداد واریانت‌ها بیش از حد است.";
  const seen = new Set<string>();
  for (const v of p.variants) {
    const size = v.size.trim(), color = v.color.trim();
    if (!size || size.length > LIMITS.sizeMax) return "سایز هر واریانت لازم است (حداکثر ۲۰ نویسه).";
    if (!color || color.length > LIMITS.colorMax) return "رنگ هر واریانت لازم است (حداکثر ۳۰ نویسه).";
    const key = `${size.toLowerCase()}|${color.toLowerCase()}`;
    if (seen.has(key)) return `واریانت «${size} / ${color}» تکراری است.`;
    seen.add(key);
    if (!isMoneyToman(v.priceToman)) return `قیمت «${size} / ${color}» باید عدد صحیح تومان بین ۱ و ${MAX_PRICE_TOMAN.toLocaleString("en")} باشد.`;
    if (v.compareAtToman != null && (!isMoneyToman(v.compareAtToman) || v.compareAtToman < v.priceToman)) return `قیمت قبل از تخفیف «${size} / ${color}» باید از قیمت فعلی کمتر نباشد.`;
    if (!Number.isSafeInteger(v.quantity) || v.quantity < 0 || v.quantity > LIMITS.maxQuantity) return `موجودی «${size} / ${color}» نامعتبر است.`;
  }
  if (p.status === "open" && !p.variants.some((v) => v.active !== false)) return "برای انتشار حداقل یک واریانت فعال لازم است.";
  if (p.images.length > LIMITS.maxImages) return `حداکثر ${LIMITS.maxImages} تصویر مجاز است.`;
  for (const img of p.images) {
    if (img.kind === "new") {
      if (!(IMAGE_TYPES as readonly string[]).includes(img.mime)) return "فقط تصویر JPG، PNG یا WebP مجاز است.";
      if (img.blob.size > LIMITS.imageMaxBytes) return "حجم هر تصویر حداکثر ۲ مگابایت است.";
      if (img.blob.size === 0) return "فایل تصویر خالی است.";
    } else if (!/^(https:\/\/|\/)\S+$/.test(img.url)) return "نشانی تصویر نامعتبر است.";
  }
  return null;
}

export type SavePayload = {
  id: string;
  seller_id: string;
  category_slug: string | null;
  title: string;
  title_fa: string;
  description: string;
  description_fa: string;
  status: DbStatus;
  tags: string[];
  images: { url: string; storage_path?: string }[];
  variants: { id?: string; size: string; color: string; price_irr: number; compare_at_price_irr: number | null; quantity: number; is_active: boolean }[];
};

/** Builds the RPC payload. Money is converted here, once. Images must already be resolved to URLs. */
export function buildSavePayload(p: ProductInput, id: string, images: { url: string; storage_path?: string }[]): SavePayload {
  const titleFa = p.titleFa.trim();
  return {
    id,
    seller_id: p.sellerId,
    category_slug: p.categorySlug || null,
    title: titleFa,
    title_fa: titleFa,
    description: (p.descriptionFa ?? "").trim(),
    description_fa: (p.descriptionFa ?? "").trim(),
    status: uiToDbStatus(p.status),
    tags: (p.tags ?? []).map((t) => t.trim()).filter(Boolean),
    images,
    variants: p.variants.map((v) => ({
      ...(v.id ? { id: v.id } : {}),
      size: v.size.trim(),
      color: v.color.trim(),
      price_irr: tomanToIrr(toman(v.priceToman)),
      compare_at_price_irr: v.compareAtToman != null ? tomanToIrr(toman(v.compareAtToman)) : null,
      quantity: v.quantity,
      is_active: v.active !== false,
    })),
  };
}

/** Turns a saved product back into an editable input (used by CSV re-import and bulk edits). */
export function toProductInput(p: AdminProduct): ProductInput {
  return {
    id: p.id,
    sellerId: p.sellerId,
    categorySlug: p.categorySlug,
    titleFa: p.titleFa,
    descriptionFa: p.descriptionFa,
    status: p.status,
    tags: p.tags,
    images: p.images.map((i) => ({ kind: "existing" as const, url: i.url, storagePath: i.storagePath })),
    variants: p.variants.map((v) => ({ id: v.id, size: v.size, color: v.color, priceToman: v.priceToman, compareAtToman: v.compareAtToman, quantity: v.quantity, active: v.active })),
  };
}

export const hasRealImage = (images: readonly { url: string }[]) => images.length > 0 && images[0].url !== FALLBACK_IMAGE;

/** Advisory checks for the table (the server decides what may really be published). */
export function publishIssues(p: Pick<AdminProduct, "titleFa" | "images" | "variants" | "sellerStatus">): { blocking: string[]; warnings: string[] } {
  const blocking: string[] = [];
  const warnings: string[] = [];
  if (p.titleFa.trim().length < LIMITS.titleMin) blocking.push("نام محصول لازم است");
  if (!p.variants.some((v) => v.active && v.priceToman > 0)) blocking.push("حداقل یک واریانت فعال با قیمت لازم است");
  if (p.sellerStatus !== "approved") blocking.push("فروشنده تأیید نشده است");
  if (!p.images.length) warnings.push("عکس واقعی توصیه می‌شود");
  if (p.variants.every((v) => v.quantity - v.reserved <= 0)) warnings.push("موجودی صفر است");
  return { blocking, warnings };
}

export const NO_VARIANT_OPTIONS = { size: NO_SIZE, color: NO_COLOR } as const;

// ---------- errors ----------

export type AdminFailureKind = "validation" | "forbidden" | "session" | "conflict" | "blocked" | "notfound" | "network" | "storage" | "unconfigured" | "busy" | "unknown";
export type AdminFailure = { ok: false; kind: AdminFailureKind; message: string; retryable: boolean };

export const adminFail = (kind: AdminFailureKind, message: string, retryable = false): AdminFailure => ({ ok: false, kind, message, retryable });

/** Maps PostgREST/Postgres errors from the admin RPCs to a user-facing failure. Server messages are Persian and safe to show for 22023/23xxx. */
export function mapAdminError(e: { message?: string; code?: string; status?: number } | null | undefined): AdminFailure {
  const m = e?.message ?? "";
  const code = e?.code ?? "";
  if (/admin access required/i.test(m)) return adminFail("forbidden", "این حساب دسترسی ادمین ندارد.");
  if (code === "PGRST301" || e?.status === 401 || /jwt (expired|invalid)|not authenticated/i.test(m)) return adminFail("session", "نشست منقضی شده؛ دوباره وارد حساب ادمین شو.");
  if (code === "42501" || /permission denied|row-level security/i.test(m)) return adminFail("session", "دسترسی رد شد؛ با حساب ادمین وارد شو (ممکن است نشست منقضی شده باشد).");
  if (code === "22023" || code === "23514") return adminFail("validation", m || "اطلاعات نامعتبر است.");
  if (code === "23505") return adminFail("conflict", m || "این مقدار تکراری است.");
  if (code === "23503") return adminFail("blocked", m || "این عملیات به‌خاطر وابستگی‌ها ممکن نیست.");
  if (code === "P0002") return adminFail("notfound", m || "محصول پیدا نشد.");
  if (/fetch|network|timeout|failed to|load failed/i.test(m)) return adminFail("network", "ارتباط با سرور برقرار نشد؛ نتیجه‌ی عملیات نامعلوم است — لیست را تازه کن و در صورت نیاز دوباره تلاش کن.", true);
  return adminFail("unknown", "عملیات ناموفق بود؛ دوباره تلاش کن.", true);
}

// ---------- deterministic ids (CSV re-import) ----------

/** Stable UUID-shaped id derived from a string (same input -> same id), used so CSV re-imports upsert the same product. */
export function deterministicUuid(seed: string): string {
  let h = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b];
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h = h.map((x, k) => Math.imul(x ^ (c + k), 0x01000193 + 2 * k) >>> 0);
  }
  const hex = h.map((x) => x.toString(16).padStart(8, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
