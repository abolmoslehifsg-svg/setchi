"use client";

import Link from "next/link";
import Image from "@/components/SafeImage";
import { formatPrice, productHref, type LiveProduct } from "@/data/products";
import { ROLE_LABEL_FA } from "@/lib/outfit-meta";
import {
  ITEM_STATUS_LABEL_FA,
  itemStatus,
  type ItemStatus,
} from "@/lib/outfit-availability";

export interface OutfitRow {
  idx: number;
  role: string;
  productId: string;
  product?: LiveProduct;
}

interface Props {
  rows: OutfitRow[];
  selectedIdx: number;
  onSelect: (idx: number) => void;
  /** null = wardrobe not loaded or empty: show no ownership information at all. */
  wardrobeCounts: Record<number, number> | null;
  alternatives: LiveProduct[];
  onSwap: (idx: number, productId: string) => void;
}

const STATUS_ICON: Record<ItemStatus, string> = {
  available: "✓",
  unavailable: "✕",
  missing: "!",
};

function StatusBadge({ status }: { status: ItemStatus }) {
  const tone =
    status === "available"
      ? "bg-[color-mix(in_srgb,var(--brand-lime)_45%,var(--card))] text-[var(--brand-deep)]"
      : "bg-[var(--muted)] text-[var(--foreground)]";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${tone}`}>
      <span aria-hidden>{STATUS_ICON[status]}</span>
      {ITEM_STATUS_LABEL_FA[status]}
    </span>
  );
}

function WardrobeBadge({ count }: { count: number }) {
  return count > 0 ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--primary)] px-2 py-0.5 text-[11px] font-medium text-[var(--primary)]">
      <span aria-hidden>◆</span>
      در کمد من ({count} تکه هم‌دسته)
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--border)] px-2 py-0.5 text-[11px] font-medium text-[var(--secondary)]">
      <span aria-hidden>+</span>
      نیاز به تکمیل
    </span>
  );
}

export function OutfitItems({ rows, selectedIdx, onSelect, wardrobeCounts, alternatives, onSwap }: Props) {
  return (
    <ul className="space-y-3" aria-label="اجزای ست">
      {rows.map((row) => {
        const p = row.product;
        const status = itemStatus(p);
        const selected = selectedIdx === row.idx;
        const detailId = `outfit-item-detail-${row.idx}`;
        return (
          <li
            key={row.idx}
            className={`rounded-2xl border bg-[var(--card)] transition-colors ${
              selected ? "border-[var(--primary)] ring-1 ring-[var(--primary)]" : "border-[var(--border)]"
            }`}
          >
            <button
              type="button"
              onClick={() => onSelect(row.idx)}
              aria-expanded={selected}
              aria-controls={detailId}
              aria-current={selected ? "true" : undefined}
              className="flex w-full items-center gap-3 p-2.5 text-right"
            >
              <span className="relative h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-[var(--muted)]">
                {p?.images?.[0] && (
                  <Image src={p.images[0]} alt="" fill className="object-cover" sizes="64px" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-[var(--secondary)]">
                  {ROLE_LABEL_FA[row.role] || row.role}
                </span>
                <span className="block truncate text-sm font-semibold">{p?.nameFa ?? "قطعه"}</span>
                <span className="mt-1 block text-sm">
                  {p ? formatPrice(p.price) : "قیمت نامشخص"}
                </span>
              </span>
              <span className="shrink-0 text-xs text-[var(--primary)]" aria-hidden>
                {selected ? "بستن" : "جزئیات"}
              </span>
            </button>

            <div className="flex flex-wrap gap-1.5 px-3 pb-3">
              <StatusBadge status={status} />
              {wardrobeCounts && <WardrobeBadge count={wardrobeCounts[row.idx] ?? 0} />}
            </div>

            {selected && (
              <div id={detailId} className="border-t border-[var(--border)] p-3 text-sm">
                {p && (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
                    {p.colors?.length > 0 && (
                      <>
                        <dt className="text-[var(--secondary)]">رنگ</dt>
                        <dd>{p.colors.join("، ")}</dd>
                      </>
                    )}
                    {p.sizes?.length > 0 && (
                      <>
                        <dt className="text-[var(--secondary)]">سایز</dt>
                        <dd dir="ltr" className="text-right">
                          {p.sizes.join(" · ")}
                        </dd>
                      </>
                    )}
                  </dl>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {p && (
                    <Link
                      href={productHref(p.id)}
                      prefetch={false}
                      className="btn btn-primary px-4 py-2 text-xs"
                    >
                      مشاهده محصول
                    </Link>
                  )}
                </div>

                <p className="mt-4 mb-2 text-xs font-medium">جایگزین‌های هم‌دسته</p>
                {alternatives.length === 0 ? (
                  <p className="text-xs text-[var(--secondary)]" role="status">
                    جایگزین هم‌دسته پیدا نشد.
                  </p>
                ) : (
                  <ul className="grid grid-cols-3 gap-2">
                    {alternatives.map((alt) => (
                      <li key={alt.id}>
                        <button
                          type="button"
                          onClick={() => onSwap(row.idx, alt.id)}
                          className="w-full overflow-hidden rounded-xl border border-[var(--border)] text-right hover:border-[var(--primary)]"
                        >
                          <span className="relative block aspect-square bg-[var(--muted)]">
                            <Image
                              src={alt.images[0]}
                              alt={alt.nameFa}
                              fill
                              className="object-cover"
                              sizes="100px"
                            />
                          </span>
                          <span className="block p-1.5">
                            <span className="block truncate text-[11px]">{alt.nameFa}</span>
                            <span className="block text-[11px] font-medium">{formatPrice(alt.price)}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
