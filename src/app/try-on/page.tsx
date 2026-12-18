"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "@/components/SafeImage";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatPrice, getAllProducts, isOrderable, products as seed, type LiveProduct } from "@/data/products";
import { Product } from "@/types";
import { useCart } from "@/context/CartContext";
import { hasColors, hasSizes, resolveVariant } from "@/lib/variants";

type PickRow = { product: Product; size: string; color: string };

export default function TryOnPage() {
  const [list, setList] = useState<Product[]>(seed.filter((p) => isOrderable(p)));
  const { addItem } = useCart();
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);
  const [picks, setPicks] = useState<PickRow[]>([]);
  const openBtnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setList(getAllProducts().filter((p) => isOrderable(p)));
  }, []);

  useEffect(() => {
    if (!panelOpen) return;
    const prev = document.activeElement as HTMLElement | null;
    const root = panelRef.current;
    const openBtn = openBtnRef.current;
    const focusables = () =>
      root
        ? Array.from(
            root.querySelectorAll<HTMLElement>(
              'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
            )
          ).filter((el) => !el.hasAttribute("disabled") && el.offsetParent !== null)
        : [];
    requestAnimationFrame(() => {
      const list = focusables();
      list[0]?.focus();
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPanelOpen(false);
        return;
      }
      if (e.key !== "Tab") return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = !!(active && root && root.contains(active));
      if (!inside) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      (prev || openBtn)?.focus?.();
    };
  }, [panelOpen]);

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

  const selected: Product[] = [];
  if (showOuter && outer[outerIdx]) selected.push(outer[outerIdx]);
  if (tops[topIdx]) selected.push(tops[topIdx]);
  if (bottoms[bottomIdx]) selected.push(bottoms[bottomIdx]);
  if (shoes[shoeIdx]) selected.push(shoes[shoeIdx]);

  const total = selected.reduce((s, p) => s + p.price, 0);
  const cycle = (len: number, idx: number, dir: 1 | -1) => (len ? (idx + dir + len) % len : 0);

  const openPanel = () => {
    if (!selected.length) {
      setMsg("ابتدا قطعات را انتخاب کن.");
      return;
    }
    setPicks(selected.map((p) => ({ product: p, size: "", color: "" })));
    setPanelOpen(true);
    setMsg("");
  };

  const canConfirm = picks.every((r) => resolveVariant(r.product, r.size, r.color) !== null);

  const confirmAdd = () => {
    if (!canConfirm) {
      setMsg("برای هر قطعه سایز و رنگ واقعی را انتخاب کن.");
      return;
    }
    for (const row of picks) {
      const p = row.product;
      const v = resolveVariant(p, row.size, row.color);
      if (!v) continue;
      addItem({
        productId: p.id,
        nameFa: p.nameFa,
        price: p.price,
        image: p.images[0],
        size: v.size,
        color: v.color,
        quantity: 1,
        stock: (p as LiveProduct).stock,
        source: { kind: "outfit", id: "try-on", title: "سازنده ترکیب لباس" },
      });
    }
    setPanelOpen(false);
    setMsg(`${picks.length} قطعه با سایز/رنگ انتخابی به سبد اضافه شد.`);
    setTimeout(() => router.push("/cart/"), 500);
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
            فقط محصولات قابل سفارش؛ قبل از افزودن به سبد سایز و رنگ واقعی را انتخاب کن.
          </p>
          <p className="mt-1 text-xs text-[var(--secondary)]">این صفحه قطعات را کنار هم می‌چیند؛ پرو مجازی روی تصویر بدن تو نیست.</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
          <div className="lg:col-span-7">
            <p className="text-sm font-medium mb-3">قطعات انتخاب‌شده</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {selected.map((p) => (
                <div key={p.id} className="rounded-xl border border-[var(--border)] overflow-hidden bg-[var(--card)]">
                  <div className="relative aspect-[3/4] bg-[var(--muted)]">
                    <Image src={p.images[0]} alt={p.nameFa} fill className="object-cover" sizes="160px" />
                  </div>
                  <p className="p-2 text-xs font-medium line-clamp-2">{p.nameFa}</p>
                </div>
              ))}
              {!selected.length && <p className="col-span-full text-sm text-[var(--secondary)]">هنوز قطعه‌ای انتخاب نشده.</p>}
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
              <button ref={openBtnRef} type="button" onClick={openPanel} className="w-full rounded-full bg-[var(--foreground)] py-3 text-sm text-[var(--background)]">
                انتخاب سایز/رنگ و افزودن به سبد
              </button>
              <div className="mt-2 min-h-[1.25rem] text-xs text-[var(--secondary)]" role="status" aria-live="polite">{msg}</div>
              <Link href="/cart/" className="mt-2 block text-center text-sm text-link">رفتن به سبد</Link>
            </div>
          </div>
        </div>
      </div>

      {panelOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="tryon-panel-title">
          <div ref={panelRef} className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[var(--background)] border border-[var(--border)] p-5 shadow-xl">
            <h2 id="tryon-panel-title" className="text-lg font-bold mb-4">سایز و رنگ هر قطعه</h2>
            <div className="space-y-5">
              {picks.map((row, i) => (
                <div key={row.product.id} className="rounded-xl border border-[var(--border)] p-3">
                  <p className="text-sm font-medium mb-2">{row.product.nameFa}</p>
                  {hasSizes(row.product) && (<>
                  <label className="block text-xs text-[var(--secondary)] mb-1">سایز</label>
                  <div className="flex flex-wrap gap-1.5 mb-3" dir="ltr">
                    {(row.product.sizes || []).map((s) => (
                      <button key={s} type="button" aria-pressed={row.size === s}
                        onClick={() => setPicks((prev) => prev.map((r, j) => (j === i ? { ...r, size: s } : r)))}
                        className={`min-w-9 h-9 px-2 rounded-lg border text-xs ${
                          row.size === s ? "bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent" : "border-[var(--border)]"
                        }`}>{s}</button>
                    ))}
                  </div></>)}
                  {hasColors(row.product) && (<>
                  <label className="block text-xs text-[var(--secondary)] mb-1">رنگ</label>
                  <div className="flex flex-wrap gap-1.5">
                    {(row.product.colors || []).map((c) => (
                      <button key={c} type="button" aria-pressed={row.color === c}
                        onClick={() => setPicks((prev) => prev.map((r, j) => (j === i ? { ...r, color: c } : r)))}
                        className={`rounded-full px-3 py-1 text-xs border ${
                          row.color === c ? "bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent" : "border-[var(--border)]"
                        }`}>{c}</button>
                    ))}
                  </div></>)}
                  {!hasSizes(row.product) && !hasColors(row.product) && (
                    <p className="text-xs text-[var(--secondary)]">این محصول سایز و رنگ ندارد.</p>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" onClick={() => setPanelOpen(false)} className="btn btn-ghost px-5 py-2.5 text-sm">انصراف</button>
              <button type="button" onClick={confirmAdd} disabled={!canConfirm} className="btn btn-cta px-5 py-2.5 text-sm disabled:opacity-50">تأیید و افزودن به سبد</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
