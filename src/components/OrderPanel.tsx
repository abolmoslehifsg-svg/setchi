"use client";

import { useMemo, useState } from "react";
import { useCart } from "@/context/CartContext";
import { formatPrice, isOrderable, LiveProduct, unavailableLabel } from "@/data/products";
import { OrderSource } from "@/lib/order";
import { findVariant, resolveVariant, variantLabelFa } from "@/lib/variants";

type Line = {
  product: LiveProduct;
  /** null while a size/colour the product requires has not been chosen yet */
  variant: { size: string; color: string } | null;
  quantity: number;
  /** database products only: the chosen real variant (uuid, toman price, sellable stock) */
  dbVariant?: ReturnType<typeof findVariant>;
};
const unitPrice = (l: Line) => l.dbVariant?.price ?? l.product.price;

type Props = {
  source: OrderSource;
  items: { product: LiveProduct; defaultSize?: string; defaultColor?: string; quantity?: number }[];
  heading?: string;
  single?: boolean;
  requireSelection?: boolean;
  selectedSize?: string;
  selectedColor?: string;
  disabled?: boolean;
};

export function OrderPanel({
  source,
  items,
  heading,
  single = false,
  requireSelection = false,
  selectedSize,
  selectedColor,
  disabled = false,
}: Props) {
  const { addItem } = useCart();
  const [msg, setMsg] = useState("");

  const lines: Line[] = useMemo(
    () =>
      items.map((it) => {
        const { product } = it;
        // With requireSelection only an explicit choice counts; otherwise fall back to the defaults.
        const size = requireSelection ? selectedSize : it.defaultSize || product.sizes?.[0];
        const color = requireSelection ? selectedColor : it.defaultColor || product.colors?.[0];
        const variant = resolveVariant(product, size, color);
        return {
          product,
          variant,
          quantity: it.quantity || 1,
          dbVariant: variant ? findVariant(product, variant.size, variant.color) : undefined,
        };
      }),
    [items, requireSelection, selectedSize, selectedColor]
  );

  const total = lines.reduce((s, l) => s + unitPrice(l) * l.quantity, 0);
  // a database product is only addable with a real, in-stock variant; local products keep the old rule
  const lineOk = (l: Line) =>
    isOrderable(l.product) && !!l.variant && (l.product.source !== "db" || (!!l.dbVariant && l.dbVariant.available >= 1));
  const allOk = lines.every(lineOk);

  const onAdd = () => {
    if (disabled || !allOk) {
      setMsg("سایز و رنگ را کامل انتخاب کن.");
      return;
    }
    for (const line of lines) {
      if (!isOrderable(line.product)) {
        setMsg(unavailableLabel(line.product) || "موجود نیست");
        return;
      }
      if (!line.variant) return;
      if (line.product.source === "db" && (!line.dbVariant || line.dbVariant.available < 1)) {
        setMsg("این ترکیب سایز و رنگ موجود نیست.");
        return;
      }
      addItem({
        productId: line.product.id,
        nameFa: line.product.nameFa,
        // display snapshot only; ordering never sends it (the server prices from product_variants)
        price: unitPrice(line),
        image: line.product.images[0],
        size: line.variant.size,
        color: line.variant.color,
        quantity: line.quantity,
        // the chosen variant's sellable stock is the limit, not the product total
        stock: line.dbVariant ? line.dbVariant.available : line.product.stock,
        variantId: line.dbVariant?.id,
        source,
      });
    }
    setMsg(single ? "به سبد اضافه شد." : "اقلام به سبد اضافه شدند.");
  };

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
      {heading && <h3 className="font-semibold mb-3">{heading}</h3>}
      <div className="space-y-2 text-sm">
        {lines.map((l) => (
          <div key={l.product.id} className="flex justify-between gap-3">
            <span className="text-[var(--secondary)]">
              {l.product.nameFa}
              {l.variant && variantLabelFa(l.variant.size, l.variant.color) && (
                <span className="block text-xs">{variantLabelFa(l.variant.size, l.variant.color)}</span>
              )}
            </span>
            <span className="font-medium shrink-0">{formatPrice(unitPrice(l) * l.quantity)}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between text-sm font-semibold">
        <span>جمع</span>
        <span>{formatPrice(total)}</span>
      </div>
      <button
        type="button"
        onClick={onAdd}
        disabled={disabled || !allOk}
        className="btn btn-cta mt-4 w-full py-3 disabled:opacity-40"
        aria-disabled={disabled || !allOk}
      >
        {single ? "افزودن به سبد" : "افزودن همه به سبد"}
      </button>
      <div className="mt-2 min-h-[1.25rem] text-xs text-[var(--secondary)]" role="status" aria-live="polite">
        {msg}
      </div>
    </div>
  );
}
