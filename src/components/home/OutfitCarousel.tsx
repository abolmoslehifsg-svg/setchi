"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Image from "@/components/SafeImage";
import { useCart } from "@/context/CartContext";
import { formatPrice, productHref, type LiveProduct } from "@/data/products";
import { getDemoProductById } from "@/lib/demo-products";
import { outfitHref } from "@/lib/outfits-storage";
import { ROLE_LABEL_FA } from "@/lib/outfit-meta";
import { choiceAvailable, hasColors, hasSizes } from "@/lib/variants";
import {
  ITEM_STATUS_LABEL_FA,
  itemStatus,
  planCartLine,
  summarizeOutfit,
  type LineChoice,
} from "@/lib/outfit-availability";
import type { Outfit } from "@/types";

const MAX_LOOKS = 5;

export function OutfitCarousel({ outfits }: { outfits: Outfit[] }) {
  const looks = outfits.slice(0, MAX_LOOKS);
  const { addItem } = useCart();
  const [cur, setCur] = useState(0);
  const [selIdx, setSelIdx] = useState(0);
  const [choices, setChoices] = useState<Record<string, LineChoice>>({});
  const [msg, setMsg] = useState("");

  const outfit = looks[cur];
  const rows = useMemo(
    () =>
      (outfit?.items ?? []).map((it, idx) => ({
        idx,
        role: it.role,
        product: getDemoProductById(it.productId) as LiveProduct | undefined,
      })),
    [outfit]
  );
  if (!outfit) return null;

  const summary = summarizeOutfit(rows);
  const key = (i: number) => `${outfit.id}:${i}`;
  const go = (n: number) => {
    setCur((n + looks.length) % looks.length);
    setSelIdx(0);
    setMsg("");
  };
  const setChoice = (i: number, patch: LineChoice) => {
    setChoices((c) => ({ ...c, [key(i)]: { ...c[key(i)], ...patch } }));
    setMsg("");
  };

  const addAvailable = () => {
    const available = rows.filter((r) => r.product && itemStatus(r.product) === "available");
    if (!available.length) {
      setMsg("هیچ‌کدام از اقلام این ست الان موجود نیست.");
      return;
    }
    const plans = available.map((r) => ({ r, plan: planCartLine(r.product!, choices[key(r.idx)] ?? {}) }));
    const bad = plans.find((p) => !p.plan.ok);
    if (bad) {
      setMsg(
        `برای «${bad.r.product!.nameFa}» ${
          !bad.plan.ok && bad.plan.reason === "variant-out" ? "این ترکیب سایز و رنگ موجود نیست." : "سایز و رنگ را انتخاب کن."
        }`
      );
      return;
    }
    for (const { r, plan } of plans) {
      if (!plan.ok) continue;
      const p = r.product!;
      addItem({
        productId: p.id,
        nameFa: p.nameFa,
        price: plan.price,
        image: p.images[0],
        size: plan.size,
        color: plan.color,
        quantity: 1,
        stock: plan.stock,
        variantId: plan.variantId,
        source: { kind: "outfit", id: outfit.id, title: outfit.titleFa },
      });
    }
    const skipped = summary.unavailableCount + summary.missingCount;
    setMsg(
      `${available.length} قلم به سبد اضافه شد.` + (skipped ? ` ${skipped} قلم ناموجود یا بدون اطلاعات اضافه نشد.` : "")
    );
  };

  const sel = rows[selIdx];

  return (
    <div>
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="relative aspect-[4/5] max-h-[70vh] overflow-hidden rounded-3xl bg-[var(--muted)] lg:max-h-none">
          <Image
            src={outfit.image}
            alt={outfit.titleFa}
            fill
            className="object-cover"
            sizes="(max-width: 1024px) 100vw, 50vw"
          />
          {sel?.product && (
            <div className="absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-2xl bg-[var(--card)]/95 p-2.5" role="status">
              <span className="relative h-12 w-10 shrink-0 overflow-hidden rounded-lg bg-[var(--muted)]">
                <Image src={sel.product.images[0]} alt="" fill className="object-cover" sizes="40px" />
              </span>
              <span className="min-w-0 text-xs">
                <span className="block text-[var(--secondary)]">قلم انتخاب‌شده</span>
                <span className="block truncate font-semibold">{sel.product.nameFa}</span>
              </span>
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-2xl font-bold">{outfit.titleFa}</h3>
            {looks.length > 1 && (
              <div className="flex items-center gap-2" role="group" aria-label="ست‌ها">
                <button type="button" onClick={() => go(cur + 1)} className="btn btn-ghost h-11 w-11" aria-label="ست بعدی">›</button>
                <span className="text-xs text-[var(--secondary)]" aria-live="polite">{cur + 1} / {looks.length}</span>
                <button type="button" onClick={() => go(cur - 1)} className="btn btn-ghost h-11 w-11" aria-label="ست قبلی">‹</button>
              </div>
            )}
          </div>
          <p className="mt-2 text-sm text-[var(--secondary)]">{outfit.descriptionFa}</p>

          <ul className="mt-5 space-y-2" aria-label="اجزای ست">
            {rows.map((r) => {
              const p = r.product;
              const st = itemStatus(p);
              const c = choices[key(r.idx)] ?? {};
              const active = r.idx === selIdx;
              return (
                <li key={r.idx} className={`rounded-2xl border bg-[var(--card)] p-2.5 ${active ? "border-[var(--primary)] ring-1 ring-[var(--primary)]" : "border-[var(--border)]"}`}>
                  <button type="button" onClick={() => setSelIdx(r.idx)} aria-pressed={active} className="flex w-full items-center gap-3 text-right">
                    <span className="relative h-16 w-14 shrink-0 overflow-hidden rounded-xl bg-[var(--muted)]">
                      {p?.images?.[0] && <Image src={p.images[0]} alt="" fill className="object-cover" sizes="56px" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs text-[var(--secondary)]">{ROLE_LABEL_FA[r.role] || r.role}</span>
                      <span className="block truncate text-sm font-semibold">{p?.nameFa ?? "قطعه"}</span>
                      <span className="block text-sm">{p ? formatPrice(p.price) : "قیمت نامشخص"}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-[var(--muted)] px-2 py-0.5 text-[11px] font-medium">
                      {st === "available" ? "✓ " : st === "unavailable" ? "✕ " : "! "}
                      {ITEM_STATUS_LABEL_FA[st]}
                    </span>
                  </button>
                  {p && st === "available" && (hasSizes(p) || hasColors(p)) && (
                    <div className="mt-2 flex flex-wrap gap-2 pr-[4.25rem]">
                      {hasSizes(p) && (
                        <label className="text-xs">
                          <span className="sr-only">سایز {p.nameFa}</span>
                          <select
                            value={c.size ?? ""}
                            onChange={(e) => setChoice(r.idx, { size: e.target.value })}
                            className="h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 text-sm"
                          >
                            <option value="">سایز</option>
                            {p.sizes.map((s) => (
                              <option key={s} value={s} disabled={!choiceAvailable(p, s, c.color || undefined)}>
                                {s}{choiceAvailable(p, s, c.color || undefined) ? "" : " (ناموجود)"}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {hasColors(p) && (
                        <label className="text-xs">
                          <span className="sr-only">رنگ {p.nameFa}</span>
                          <select
                            value={c.color ?? ""}
                            onChange={(e) => setChoice(r.idx, { color: e.target.value })}
                            className="h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 text-sm"
                          >
                            <option value="">رنگ</option>
                            {p.colors.map((col) => (
                              <option key={col} value={col} disabled={!choiceAvailable(p, c.size || undefined, col)}>
                                {col}{choiceAvailable(p, c.size || undefined, col) ? "" : " (ناموجود)"}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <Link href={productHref(p.id)} prefetch={false} className="self-center text-xs text-link">مشاهده محصول</Link>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="mt-5 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-sm text-[var(--secondary)]">قیمت کل ست ({summary.count} تکه)</p>
                <p className="text-xl font-bold">{summary.total > 0 ? formatPrice(summary.total) : "—"}</p>
              </div>
              <Link href={outfitHref(outfit.id)} prefetch={false} className="btn btn-ghost px-4 py-2 text-sm">مشاهده استایل</Link>
            </div>
            {(summary.unavailableCount > 0 || summary.missingCount > 0) && (
              <p className="mt-2 text-xs text-[var(--secondary)]">
                جمع شامل اقلام ناموجود هم هست؛ جمع اقلام موجود: {formatPrice(summary.availableTotal)} ({summary.availableCount} تکه).
              </p>
            )}
            <button type="button" onClick={addAvailable} disabled={summary.availableCount === 0} className="btn btn-cta mt-3 w-full py-3 disabled:opacity-40">
              افزودن اقلام موجود به سبد
            </button>
            <p className="mt-2 min-h-[1.25rem] text-xs text-[var(--secondary)]" role="status" aria-live="polite">{msg}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
