import { IRR_PER_TOMAN, MAX_PRICE_TOMAN } from "@/lib/money";
import { IMAGE_TYPES, LIMITS } from "@/lib/admin-products-model";

/** Pure seller-center model: labels, form validation and the payload for the `seller_save_product` RPC. No I/O. */

export type SellerProductStatus = "draft" | "pending_review" | "active" | "inactive" | "rejected";
export const PRODUCT_STATUS_LABEL: Record<SellerProductStatus, string> = {
  draft: "پیش‌نویس",
  pending_review: "در انتظار تأیید",
  active: "منتشرشده",
  inactive: "غیرفعال",
  rejected: "ردشده",
};
export const SELLER_ORDER_STATUS_LABEL: Record<string, string> = {
  pending: "جدید",
  accepted: "تأییدشده",
  preparing: "در حال آماده‌سازی",
  shipped: "ارسال‌شده",
  delivered: "تحویل‌شده",
  cancelled: "لغوشده",
  refunded: "مرجوع‌شده",
};

export type FormVariant = { size: string; color: string; sku: string; priceToman: string; compareToman: string; quantity: string; active: boolean; reserved?: number };
export type FormImage =
  | { kind: "existing"; url: string; storagePath: string }
  | { kind: "new"; blob: Blob; mime: string; preview: string };
export type SellerForm = {
  id?: string;
  titleFa: string;
  descriptionFa: string;
  categorySlug: string;
  variants: FormVariant[];
  images: FormImage[];
};

export const emptyVariant = (): FormVariant => ({ size: "", color: "", sku: "", priceToman: "", compareToman: "", quantity: "0", active: true });
export const emptyForm = (): SellerForm => ({ titleFa: "", descriptionFa: "", categorySlug: "", variants: [emptyVariant()], images: [] });

/** Whole non-negative integer from user text (accepts Persian/Arabic digits and separators). Null when invalid. */
export function parseWhole(text: string): number | null {
  const t = text
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[,٬\s،]/g, "");
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isSafeInteger(n) ? n : null;
}

/** First problem found, as a Persian sentence, or null. `submit` adds the requirements for sending to review. */
export function validateSellerForm(f: SellerForm, submit: boolean): string | null {
  const title = f.titleFa.trim();
  if (title.length < LIMITS.titleMin || title.length > LIMITS.titleMax) return `نام محصول باید ${LIMITS.titleMin} تا ${LIMITS.titleMax} نویسه باشد.`;
  if (f.descriptionFa.trim().length > LIMITS.descriptionMax) return `توضیحات حداکثر ${LIMITS.descriptionMax} نویسه است.`;
  if (f.variants.length < 1 || f.variants.length > LIMITS.maxVariants) return "حداقل یک واریانت (سایز/رنگ) لازم است.";
  const seen = new Set<string>();
  let active = 0;
  for (const [i, v] of f.variants.entries()) {
    const label = `واریانت ${i + 1}`;
    if (!v.size.trim() || v.size.trim().length > LIMITS.sizeMax) return `${label}: سایز را وارد کن (حداکثر ${LIMITS.sizeMax} نویسه).`;
    if (!v.color.trim() || v.color.trim().length > LIMITS.colorMax) return `${label}: رنگ را وارد کن (حداکثر ${LIMITS.colorMax} نویسه).`;
    const price = parseWhole(v.priceToman);
    if (price === null || price < 1 || price > MAX_PRICE_TOMAN) return `${label}: قیمت باید عدد صحیح مثبت (تومان) باشد.`;
    if (v.compareToman.trim()) {
      const c = parseWhole(v.compareToman);
      if (c === null || c < price || c > MAX_PRICE_TOMAN) return `${label}: قیمت قبل از تخفیف باید عددی بزرگ‌تر یا مساوی قیمت فعلی باشد.`;
    }
    const q = parseWhole(v.quantity);
    if (q === null || q > LIMITS.maxQuantity) return `${label}: موجودی باید عدد صحیح صفر یا بیشتر باشد.`;
    if (v.reserved !== undefined && q < v.reserved) return `${label}: موجودی نمی‌تواند کمتر از مقدار رزروشده (${v.reserved}) باشد.`;
    if (v.sku.trim() && !/^[A-Za-z0-9._-]{1,40}$/.test(v.sku.trim())) return `${label}: SKU فقط حروف انگلیسی، عدد و . _ - (حداکثر ۴۰) باشد.`;
    const key = `${v.size.trim().toLowerCase()}|${v.color.trim().toLowerCase()}`;
    if (seen.has(key)) return `${label}: ترکیب سایز و رنگ تکراری است.`;
    seen.add(key);
    if (v.active) active += 1;
  }
  if (f.images.length > LIMITS.maxImages) return `حداکثر ${LIMITS.maxImages} عکس مجاز است.`;
  for (const img of f.images) {
    if (img.kind === "new") {
      if (!(IMAGE_TYPES as readonly string[]).includes(img.mime)) return "فقط تصویر JPG، PNG یا WebP مجاز است.";
      if (img.blob.size > LIMITS.imageMaxBytes) return "حجم هر عکس حداکثر ۲ مگابایت است.";
    }
  }
  if (submit) {
    if (!f.categorySlug) return "برای ارسال به بازبینی، دسته را انتخاب کن.";
    if (f.images.length < 1) return "برای ارسال به بازبینی حداقل یک عکس لازم است.";
    if (active < 1) return "برای ارسال به بازبینی حداقل یک واریانت فعال لازم است.";
  }
  return null;
}

export type SavePayload = {
  id?: string;
  title_fa: string;
  description_fa: string;
  category_slug: string | null;
  submit: boolean;
  images: { url: string; storage_path: string }[];
  variants: { size: string; color: string; sku?: string; price_irr: number; compare_at_price_irr: number | null; quantity: number; is_active: boolean }[];
};

/** Toman (what the seller types) -> IRR (what the database stores); the only conversion point is IRR_PER_TOMAN. */
export function buildSellerPayload(f: SellerForm, images: { url: string; storage_path: string }[], submit: boolean): SavePayload {
  return {
    ...(f.id ? { id: f.id } : {}),
    title_fa: f.titleFa.trim(),
    description_fa: f.descriptionFa.trim(),
    category_slug: f.categorySlug || null,
    submit,
    images,
    variants: f.variants.map((v) => ({
      size: v.size.trim(),
      color: v.color.trim(),
      ...(v.sku.trim() ? { sku: v.sku.trim() } : {}),
      price_irr: (parseWhole(v.priceToman) as number) * IRR_PER_TOMAN,
      compare_at_price_irr: v.compareToman.trim() ? (parseWhole(v.compareToman) as number) * IRR_PER_TOMAN : null,
      quantity: parseWhole(v.quantity) as number,
      is_active: v.active,
    })),
  };
}

/** Maps the RPC's variant rows (IRR) back to the form (toman). */
export function variantsFromRows(rows: { size: string; color: string; sku: string; price_irr: number; compare_at_price_irr: number | null; quantity: number; reserved: number; is_active: boolean }[]): FormVariant[] {
  return rows.map((r) => ({
    size: r.size, color: r.color, sku: r.sku,
    priceToman: String(r.price_irr / IRR_PER_TOMAN),
    compareToman: r.compare_at_price_irr ? String(r.compare_at_price_irr / IRR_PER_TOMAN) : "",
    quantity: String(r.quantity), active: r.is_active, reserved: r.reserved,
  }));
}
