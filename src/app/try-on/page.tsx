"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatPrice, getAllProducts, products as seed } from "@/data/products";
import { outfits } from "@/data/outfits";
import { Product } from "@/types";
import { useCart } from "@/context/CartContext";

export default function TryOnPage() {
  const [list, setList] = useState<Product[]>(seed);
  const { addItem } = useCart();
  const router = useRouter();
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setList(getAllProducts());
  }, []);

  const tops = useMemo(
    () => list.filter((p) => p.category === "oversized-tshirt" || p.category === "hoodie"),
    [list]
  );
  const bottoms = useMemo(() => list.filter((p) => p.category === "cargo-pants"), [list]);
  const shoes = useMemo(() => list.filter((p) => p.category === "sneakers"), [list]);
  const outer = useMemo(() => list.filter((p) => p.category === "jacket"), [list]);

  const [topIdx, setTopIdx] = useState(0);
  const [bottomIdx, setBottomIdx] = useState(0);
  const [shoeIdx, setShoeIdx] = useState(0);
  const [outerIdx, setOuterIdx] = useState(0);
  const [showOuter, setShowOuter] = useState(true);

  const selected: { role: string; product: Product }[] = [];
  if (showOuter && outer[outerIdx]) selected.push({ role: "رویه", product: outer[outerIdx] });
  if (tops[topIdx]) selected.push({ role: "بالا", product: tops[topIdx] });
  if (bottoms[bottomIdx]) selected.push({ role: "پایین", product: bottoms[bottomIdx] });
  if (shoes[shoeIdx]) selected.push({ role: "کفش", product: shoes[shoeIdx] });

  const total = selected.reduce((s, i) => s + i.product.price, 0);
  const layerImages = selected.map((s) => s.product.images[0]).filter(Boolean) as string[];
  const heroImage = layerImages[0] || outfits[1]?.image || tops[0]?.images[0];
  const cycle = (len: number, idx: number, dir: 1 | -1) => (len ? (idx + dir + len) % len : 0);

  const addComboToCart = () => {
    if (!selected.length) {
      setMsg("ابتدا قطعات را انتخاب کن.");
      return;
    }
    for (const row of selected) {
      const p = row.product;
      addItem({
        productId: p.id,
        nameFa: p.nameFa,
        price: p.price,
        image: p.images[0],
        size: p.sizes[0] || "M",
        color: p.colors[0] || "Black",
        quantity: 1,
        source: { kind: "outfit", id: "try-on", title: "سازنده ترکیب لباس" },
      });
    }
    setMsg(`${selected.length} قطعه به سبد اضافه شد.`);
    setTimeout(() => router.push("/cart/"), 400);
  };

  const Slot = ({
    title, items, idx, setIdx,
  }: {
    title: string;
    items: Product[];
    idx: number;
    setIdx: (n: number) => void;
  }) => (
    <div className="rounded-xl border border-[var(--border)] p-3">
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-medium">{title}</p>
        <div className="flex gap-1">
          <button type="button" className="w-8 h-8 rounded-lg border border-[var(--border)]" onClick={() => setIdx(cycle(items.length, idx, -1))} disabled={!items.length}>‹</button>
          <button type="button" className="w-8 h-8 rounded-lg border border-[var(--border)]" onClick={() => setIdx(cycle(items.length, idx, 1))} disabled={!items.length}>›</button>
        </div>
      </div>
      {items[idx] ? (
        <div className="flex gap-3">
          <div className="relative h-16 w-14 shrink-0 overflow-hidden rounded-lg bg-[var(--muted)]">
            <Image src={items[idx].images[0]} alt="" fill className="object-cover" sizes="56px" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{items[idx].nameFa}</p>
            <p className="text-xs text-[var(--secondary)]">{formatPrice(items[idx].price)}</p>
          </div>
        </div>
      ) : (
        <p className="text-xs text-[var(--secondary)]">موردی نیست</p>
      )}
    </div>
  );

  return (
    <div className="min-h-[80vh]" dir="rtl">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
        <div className="mb-8 max-w-2xl">
          <p className="text-xs font-medium tracking-widest text-[var(--accent)] uppercase mb-2">تجربی</p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">سازنده ترکیب لباس</h1>
          <p className="mt-3 text-[var(--secondary)] leading-relaxed">
            قطعات را کنار هم ببین و یکجا به سبد اضافه کن. این شبیه‌سازی واقعی لباس روی بدن نیست.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
          <div className="lg:col-span-7">
            <div className="relative aspect-[3/4] max-w-md mx-auto rounded-2xl overflow-hidden bg-[var(--muted)] border border-[var(--border)]">
              {heroImage && (
                <Image src={heroImage} alt="ترکیب انتخابی" fill className="object-cover" sizes="(max-width:1024px) 100vw, 50vw" />
              )}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={showOuter} onChange={(e) => setShowOuter(e.target.checked)} />
              رویه (کاپشن/کت)
            </label>
            {showOuter && <Slot title="رویه" items={outer} idx={outerIdx} setIdx={setOuterIdx} />}
            <Slot title="بالاتنه" items={tops} idx={topIdx} setIdx={setTopIdx} />
            <Slot title="پایین‌تنه" items={bottoms} idx={bottomIdx} setIdx={setBottomIdx} />
            <Slot title="کفش" items={shoes} idx={shoeIdx} setIdx={setShoeIdx} />

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 mt-4">
              <div className="flex justify-between text-sm mb-3">
                <span>جمع تقریبی</span>
                <span className="font-bold">{formatPrice(total)}</span>
              </div>
              <p className="text-[11px] text-[var(--secondary)] mb-3">
                سایز/رنگ پیش‌فرض هر محصول اضافه می‌شود؛ در سبد می‌توانی عوض کنی.
              </p>
              <button type="button" onClick={addComboToCart} className="w-full rounded-full bg-[var(--foreground)] py-3 text-sm text-[var(--background)]">
                افزودن ترکیب به سبد
              </button>
              <div className="mt-2 min-h-[1.25rem] text-xs text-[var(--secondary)]" role="status" aria-live="polite">{msg}</div>
              <Link href="/cart/" className="mt-2 block text-center text-sm text-link">رفتن به سبد</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
