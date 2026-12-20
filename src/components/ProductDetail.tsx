"use client";

import { useEffect, useState } from "react";
import Image from "@/components/SafeImage";
import Link from "next/link";
import { OutfitCard } from "@/components/OutfitCard";
import { OrderPanel } from "@/components/OrderPanel";
import { outfits } from "@/data/outfits";
import { FALLBACK_IMAGE, formatPrice, hasKnownStock, isOrderable } from "@/data/products";
import { choiceAvailable, findVariant, hasColors, hasSizes, resolveVariant } from "@/lib/variants";
import { LiveProductPrice } from "@/components/LiveProductPrice";
import { categoryLabel } from "@/lib/categories";
import { useLiveProduct } from "@/lib/use-live-catalog";
import { useFavorites } from "@/context/FavoritesContext";
import { HeartButton } from "@/components/HeartButton";

export function ProductDetail({
  id,
  includeDrafts = true,
}: {
  id: string;
  includeDrafts?: boolean;
}) {
  const { product, ready, error, reload } = useLiveProduct(id, includeDrafts);
  const { isProductFavorite, toggleProductFavorite } = useFavorites();
  const [size, setSize] = useState("");
  const [color, setColor] = useState("");
  const [imgIdx, setImgIdx] = useState(0);

  useEffect(() => {
    setSize("");
    setColor("");
    setImgIdx(0);
  }, [product?.id]);

  if (!product) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <p className={error ? "text-red-600" : "text-[var(--secondary)]"} role={error ? "alert" : "status"}>
          {error ? error : ready ? "محصول پیدا نشد." : "در حال بارگذاری..."}
        </p>
        {error && (
          <button type="button" onClick={reload} className="mt-4 rounded-full border border-[var(--border)] px-7 py-3 text-sm font-medium hover:bg-[var(--muted)]">
            تلاش دوباره
          </button>
        )}
        {ready && !error && (
          <Link
            href="/products/"
            className="mt-6 inline-block rounded-full border border-[var(--border)] px-7 py-3 text-sm font-medium hover:bg-[var(--muted)] transition-colors"
          >
            بازگشت به کاتالوگ
          </Link>
        )}
      </div>
    );
  }

  const soldOut = !isOrderable(product);
  const relatedOutfits = outfits.filter((o) =>
    o.items.some((item) => item.productId === product.id)
  );
  const images = product.images?.length ? product.images : [FALLBACK_IMAGE];
  const sizes = product.sizes ?? [];
  const colors = product.colors ?? [];
  // size / colour are only required when the product offers any (e.g. accessories may have none)
  const resolved = resolveVariant(product, size, color);
  const dbVariant = resolved ? findVariant(product, resolved.size, resolved.color) : undefined;
  // database products: the chosen combination must exist AND have stock (the DB re-checks at order time)
  const comboOk = product.source !== "db" || !resolved || (!!dbVariant && dbVariant.available >= 1);
  const canAdd = !soldOut && resolved !== null && comboOk;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <div className="relative aspect-[4/5] max-h-[75vh] w-full overflow-hidden rounded-3xl bg-[var(--muted)] sm:aspect-[3/4] sm:max-h-none">
            <Image
              src={images[imgIdx] || images[0]}
              alt={`${product.nameFa} — تصویر ${imgIdx + 1} از ${images.length}`}
              fill
              className="object-cover"
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
            />
            <div className="absolute top-3 left-3 z-10">
              <HeartButton
                active={isProductFavorite(product.id)}
                onToggle={() => toggleProductFavorite(product.id)}
              />
            </div>
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setImgIdx((i) => (i + 1) % images.length)}
                  className="absolute right-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--card)]/90 text-lg shadow-sm hover:bg-[var(--card)]"
                  aria-label="تصویر بعدی"
                >
                  ›
                </button>
                <button
                  type="button"
                  onClick={() => setImgIdx((i) => (i - 1 + images.length) % images.length)}
                  className="absolute left-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--card)]/90 text-lg shadow-sm hover:bg-[var(--card)]"
                  aria-label="تصویر قبلی"
                >
                  ‹
                </button>
                <span className="absolute bottom-3 right-3 rounded-full bg-[var(--card)]/90 px-2.5 py-1 text-xs" aria-hidden>
                  {imgIdx + 1} / {images.length}
                </span>
              </>
            )}
          </div>
          {images.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="تصاویر محصول">
              {images.map((src, i) => (
                <button
                  key={src + i}
                  type="button"
                  onClick={() => setImgIdx(i)}
                  className={`relative h-20 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition-colors ${
                    i === imgIdx ? "border-[var(--primary)]" : "border-transparent opacity-80 hover:opacity-100"
                  }`}
                  aria-label={`تصویر ${i + 1}`}
                  aria-pressed={i === imgIdx}
                >
                  <Image src={src} alt="" fill className="object-cover" sizes="64px" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <p className="text-sm text-[var(--accent)] font-medium">{product.categoryFa || categoryLabel(product.category)}</p>
          <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight">{product.nameFa}</h1>
          {(product.brandFa || product.sellerName) && (
            <p className="mt-2 text-sm text-[var(--secondary)]">
              {product.brandFa && <span>برند: {product.brandFa}</span>}
              {product.brandFa && product.sellerName && " · "}
              {product.sellerName && <span>فروشنده: {product.sellerName}</span>}
            </p>
          )}
          <div className="mt-4">
            {product.source === "db" ? (
              <div className="text-2xl font-bold" aria-live="polite">
                {dbVariant ? formatPrice(dbVariant.price) : `${new Set(product.variants?.map((v) => v.price)).size > 1 ? "از " : ""}${formatPrice(product.price)}`}
              </div>
            ) : (
              <LiveProductPrice
                productId={product.id}
                fallbackPrice={product.price}
                className="text-2xl font-bold"
              />
            )}
          </div>

          {product.descriptionFa && (
            <p className="mt-6 text-[var(--secondary)] leading-relaxed">{product.descriptionFa}</p>
          )}

          <div className="mt-8 space-y-5">
            {hasSizes(product) && (
            <div>
              <h3 className="text-sm font-medium mb-2">
                سایز <span className="text-[var(--secondary)] font-normal">({size || "انتخاب نشده"})</span>
              </h3>
              <div className="flex flex-wrap gap-2" dir="ltr" role="group" aria-label="انتخاب سایز">
                {sizes.map((s) => {
                  const active = size === s;
                  const avail = choiceAvailable(product, s, color || undefined);
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSize(s)}
                      disabled={!avail}
                      title={avail ? undefined : "ناموجود"}
                      className={`min-w-11 h-11 px-3 flex items-center justify-center rounded-lg border text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through ${
                        active
                          ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]"
                          : "border-[var(--border)] hover:border-[var(--primary)]"
                      }`}
                      aria-pressed={active}
                    >
                      {s}
                      {!avail && <span className="sr-only"> (ناموجود)</span>}
                    </button>
                  );
                })}
              </div>
            </div>
            )}
            {hasColors(product) && (
            <div>
              <h3 className="text-sm font-medium mb-2">
                رنگ <span className="text-[var(--secondary)] font-normal">({color || "انتخاب نشده"})</span>
              </h3>
              <div className="flex flex-wrap gap-2" role="group" aria-label="انتخاب رنگ">
                {colors.map((c) => {
                  const active = color === c;
                  const avail = choiceAvailable(product, size || undefined, c);
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      disabled={!avail}
                      title={avail ? undefined : "ناموجود"}
                      className={`rounded-full px-3 py-1.5 text-sm border transition-colors disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through ${
                        active
                          ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]"
                          : "border-[var(--border)] bg-[var(--muted)] hover:border-[var(--primary)]"
                      }`}
                      aria-pressed={active}
                    >
                      {active && <span aria-hidden>✓ </span>}
                      {c}
                      {!avail && <span className="sr-only"> (ناموجود)</span>}
                    </button>
                  );
                })}
              </div>
            </div>
            )}
          </div>

          <div className="mt-6 rounded-xl border border-[var(--border)] p-4 text-sm text-[var(--secondary)]">
            <p>ارسال و مرجوعی پس از تأیید فروشنده هماهنگ می‌شود.</p>
          </div>

          <p className="mt-4 text-sm font-medium" role="status">
            {soldOut ? (
              <span>✕ ناموجود</span>
            ) : hasKnownStock(product) && product.stock <= 5 ? (
              <span>✓ موجود — فقط {product.stock} عدد باقی مانده</span>
            ) : (
              <span>✓ موجود</span>
            )}
          </p>

          {!soldOut ? (
            <div className="mt-4">
              {!canAdd && (
                <p className="mb-2 text-xs text-[var(--secondary)]" role="status">
                  {resolved && !comboOk ? "این ترکیب سایز و رنگ موجود نیست." : "سایز و رنگ را انتخاب کن، بعد به سبد اضافه کن."}
                </p>
              )}
              <OrderPanel
                source={{ kind: "product", id: product.id, title: product.nameFa }}
                single
                heading="افزودن به سبد"
                items={[{
                  product,
                  defaultSize: size,
                  defaultColor: color,
                  quantity: 1,
                }]}
                requireSelection
                selectedSize={size}
                selectedColor={color}
                disabled={!canAdd}
              />
            </div>
          ) : (
            <p className="mt-4 text-sm text-red-600">فعلاً قابل سفارش نیست.</p>
          )}

          <div className="mt-6">
            <Link href="/products/" className="btn btn-ghost px-7 py-3 text-sm">
              بازگشت به کاتالوگ
            </Link>
          </div>
        </div>
      </div>

      {relatedOutfits.length > 0 && (
        <section className="mt-16">
          <h2 className="text-xl font-bold mb-6">استایل‌های شامل این محصول</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {relatedOutfits.slice(0, 3).map((o) => (
              <OutfitCard key={o.id} outfit={o} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
