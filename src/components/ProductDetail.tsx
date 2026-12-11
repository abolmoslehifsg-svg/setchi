"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { OutfitCard } from "@/components/OutfitCard";
import { OrderPanel } from "@/components/OrderPanel";
import { outfits } from "@/data/outfits";
import { formatPrice, isOrderable } from "@/data/products";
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
  const { product, ready } = useLiveProduct(id, includeDrafts);
  const { isProductFavorite, toggleProductFavorite } = useFavorites();
  const [size, setSize] = useState("");
  const [color, setColor] = useState("");
  const [imgIdx, setImgIdx] = useState(0);

  useEffect(() => {
    if (!product) return;
    setSize(product.sizes[0] || "");
    setColor(product.colors[0] || "");
    setImgIdx(0);
  }, [product?.id]);

  if (!product) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <p className="text-[var(--secondary)]">
          {ready ? "محصول پیدا نشد." : "در حال بارگذاری..."}
        </p>
        {ready && (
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
  const hasDiscount =
    product.originalPrice != null && product.originalPrice !== product.price;
  const relatedOutfits = outfits.filter((o) =>
    o.items.some((item) => item.productId === product.id)
  );
  const images = product.images?.length ? product.images : ["/placeholder.png"];
  const canAdd = !soldOut && Boolean(size && color);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16">
        <div>
          <div className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-[var(--muted)]">
            <Image
              src={images[imgIdx] || images[0]}
              alt={product.nameFa}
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
          </div>
          {images.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {images.map((src, i) => (
                <button
                  key={src + i}
                  type="button"
                  onClick={() => setImgIdx(i)}
                  className={`relative h-16 w-14 shrink-0 overflow-hidden rounded-lg border ${
                    i === imgIdx ? "border-[var(--primary)]" : "border-[var(--border)]"
                  }`}
                  aria-label={`تصویر ${i + 1}`}
                  aria-pressed={i === imgIdx}
                >
                  <Image src={src} alt="" fill className="object-cover" sizes="56px" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <p className="text-sm text-[var(--accent)] font-medium">{categoryLabel(product.category)}</p>
          <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight">{product.nameFa}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-lg font-semibold">
            <span>{formatPrice(product.price)}</span>
            {hasDiscount && (
              <span className="text-sm font-normal text-[var(--secondary)] line-through">
                {formatPrice(product.originalPrice!)}
              </span>
            )}
          </div>

          {product.descriptionFa && (
            <p className="mt-6 text-[var(--secondary)] leading-relaxed">{product.descriptionFa}</p>
          )}

          <div className="mt-8 space-y-5">
            <div>
              <h3 className="text-sm font-medium mb-2">
                سایز <span className="text-[var(--secondary)] font-normal">({size || "انتخاب نشده"})</span>
              </h3>
              <div className="flex flex-wrap gap-2" dir="ltr" role="group" aria-label="انتخاب سایز">
                {product.sizes.map((s) => {
                  const active = size === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSize(s)}
                      className={`min-w-11 h-11 px-3 flex items-center justify-center rounded-lg border text-sm font-medium transition-colors ${
                        active
                          ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]"
                          : "border-[var(--border)] hover:border-[var(--primary)]"
                      }`}
                      aria-pressed={active}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <h3 className="text-sm font-medium mb-2">
                رنگ <span className="text-[var(--secondary)] font-normal">({color || "انتخاب نشده"})</span>
              </h3>
              <div className="flex flex-wrap gap-2" role="group" aria-label="انتخاب رنگ">
                {product.colors.map((c) => {
                  const active = color === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`rounded-full px-3 py-1.5 text-sm border transition-colors ${
                        active
                          ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]"
                          : "border-[var(--border)] bg-[var(--muted)] hover:border-[var(--primary)]"
                      }`}
                      aria-pressed={active}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-[var(--border)] p-4 text-sm text-[var(--secondary)]">
            <p>ارسال و مرجوعی پس از تأیید فروشنده هماهنگ می‌شود.</p>
          </div>

          {!soldOut ? (
            <div className="mt-8">
              {!canAdd && (
                <p className="mb-2 text-xs text-[var(--secondary)]" role="status">
                  سایز و رنگ را انتخاب کن، بعد به سبد اضافه کن.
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
            <p className="mt-8 text-sm text-red-600">فعلاً قابل سفارش نیست.</p>
          )}

          <div className="mt-6">
            <Link href="/products/" className="rounded-full border border-[var(--border)] px-7 py-3 text-sm font-medium hover:bg-[var(--muted)]">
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
