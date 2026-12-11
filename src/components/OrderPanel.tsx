"use client";

import { useMemo, useState } from "react";
import { useCart } from "@/context/CartContext";
import { formatPrice, isOrderable, LiveProduct, unavailableLabel } from "@/data/products";
import { OrderSource } from "@/lib/order";

type Line = {
  product: LiveProduct;
  size: string;
  color: string;
  quantity: number;
};

type Props = {
  source: OrderSource;
  items: { product: LiveProduct; defaultSize?: string; defaultColor?: string; quantity?: number }[];
  heading?: string;
  single?: boolean;
  includeDrafts?: boolean;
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
      items.map((it) => ({
        product: it.product,
        size: (requireSelection ? selectedSize : undefined) || it.defaultSize || it.product.sizes[0] || "M",
        color: (requireSelection ? selectedColor : undefined) || it.defaultColor || it.product.colors[0] || "Black",
        quantity: it.quantity || 1,
      })),
    [items, requireSelection, selectedSize, selectedColor]
  );

  const total = lines.reduce((s, l) => s + l.product.price * l.quantity, 0);
  const allOk = lines.every((l) => isOrderable(l.product) && l.size && l.color);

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
      addItem({
        productId: line.product.id,
        nameFa: line.product.nameFa,
        price: line.product.price,
        image: line.product.images[0],
        size: line.size,
        color: line.color,
        quantity: line.quantity,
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
              <span className="block text-xs">
                {l.size} · {l.color}
              </span>
            </span>
            <span className="font-medium shrink-0">{formatPrice(l.product.price * l.quantity)}</span>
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
