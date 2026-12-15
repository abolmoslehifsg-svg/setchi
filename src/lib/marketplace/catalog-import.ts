import type { Product } from "@/types";
import { BUILTIN_CATEGORIES } from "@/lib/categories";
import { toman, tomanToIrr } from "@/lib/money";
import { NO_COLOR, NO_SIZE } from "@/lib/variants";

/**
 * Builds the payload for `public.import_sample_catalog(seller_id, payload, status)` from the bundled sample products.
 * The ONLY unit change happens here: toman -> IRR via `tomanToIrr`. Ids are not invented: products are keyed by
 * `external_ref = "sample:<id>"` and variants by a deterministic SKU, so the database assigns the real UUIDs and a
 * re-run updates the same rows instead of creating duplicates.
 */
export const SAMPLE_DEFAULT_STOCK = 20;

export type ImportVariant = { sku: string; size: string; color: string; price_irr: number; quantity: number };
export type ImportProduct = {
  external_ref: string;
  title: string;
  title_fa: string;
  description: string;
  description_fa: string;
  category_slug: string;
  tags: string[];
  images: string[];
  variants: ImportVariant[];
};
export type ImportPayload = { categories: { slug: string; name_fa: string }[]; products: ImportProduct[] };

const slugPart = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "X";
export const sampleSku = (productId: string, size: string, color: string) => `SMP-${slugPart(productId)}-${slugPart(size)}-${slugPart(color)}`;

export function buildSampleCatalogPayload(products: Product[], stock = SAMPLE_DEFAULT_STOCK): ImportPayload {
  const used = new Set<string>();
  const out: ImportProduct[] = products.map((p) => {
    used.add(p.category);
    const sizes = p.sizes?.length ? p.sizes : [NO_SIZE];
    const colors = p.colors?.length ? p.colors : [NO_COLOR];
    const priceIrr = tomanToIrr(toman(p.price));
    return {
      external_ref: `sample:${p.id}`,
      title: p.name,
      title_fa: p.nameFa,
      description: p.description,
      description_fa: p.descriptionFa,
      category_slug: p.category,
      tags: [...new Set([...(p.tags ?? []), "sample"])],
      images: p.images ?? [],
      variants: sizes.flatMap((size) => colors.map((color) => ({ sku: sampleSku(p.id, size, color), size, color, price_irr: priceIrr, quantity: stock }))),
    };
  });
  const categories = BUILTIN_CATEGORIES.filter((c) => used.has(c.id)).map((c) => ({ slug: c.id, name_fa: c.label }));
  return { categories, products: out };
}

/** Structural self-check used by the generator and the tests: unique refs/SKUs/combinations, integer IRR prices. */
export function validateImportPayload(payload: ImportPayload): string[] {
  const problems: string[] = [];
  const refs = new Set<string>();
  const skus = new Set<string>();
  for (const p of payload.products) {
    if (refs.has(p.external_ref)) problems.push(`duplicate external_ref ${p.external_ref}`);
    refs.add(p.external_ref);
    const combos = new Set<string>();
    for (const v of p.variants) {
      if (skus.has(v.sku)) problems.push(`duplicate sku ${v.sku}`);
      skus.add(v.sku);
      const c = `${v.size}|${v.color}`;
      if (combos.has(c)) problems.push(`duplicate combination ${p.external_ref} ${c}`);
      combos.add(c);
      if (!Number.isSafeInteger(v.price_irr) || v.price_irr < 0 || v.price_irr % 10 !== 0) problems.push(`bad price ${v.sku}`);
      if (!Number.isInteger(v.quantity) || v.quantity < 0) problems.push(`bad quantity ${v.sku}`);
    }
    if (!p.variants.length) problems.push(`no variants ${p.external_ref}`);
  }
  return problems;
}
