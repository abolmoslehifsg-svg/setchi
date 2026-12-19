import { PhotoTile } from "./Photos";

/**
 * Hero visual: the SETCHI idea in one picture — pieces from "my wardrobe" become an outfit.
 * Sample pieces (labelled as such); no claim about a specific user or product. All text is real HTML (translatable, readable).
 */
export function WardrobeToOutfit({ className = "" }: { className?: string }) {
  return (
    <div className={`grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3 ${className}`} dir="rtl" role="group" aria-label="نمونه‌ی نمایشی: لباس‌های کمد من تبدیل به یک ترکیب می‌شوند">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 text-[var(--foreground)] shadow-lg">
        <p className="mb-2 text-xs font-semibold">کمد من</p>
        <div className="grid grid-cols-2 gap-2">
          <PhotoTile photo="tee-black" label="تی‌شرت" />
          <PhotoTile photo="hoodie-green" label="هودی" />
          <PhotoTile photo="pants-green" label="شلوار" />
          <PhotoTile photo="hoodie-beige" label="هودی گرم" />
        </div>
      </div>
      <span aria-hidden className="text-2xl text-[var(--accent)]">←</span>
      <div className="rounded-2xl border border-[color-mix(in_srgb,var(--accent)_55%,transparent)] bg-[var(--card)] p-3 text-[var(--foreground)] shadow-lg">
        <p className="mb-2 text-xs font-semibold">ترکیب پیشنهادی</p>
        <div className="grid grid-cols-2 gap-2">
          <PhotoTile photo="tee-beige" label="تی‌شرت" />
          <PhotoTile photo="pants-green" label="شلوار" />
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-foreground)]">روزمره</span>
          <span className="rounded-full bg-[var(--muted)] px-2 py-0.5 text-[10px]">پاییز</span>
        </div>
      </div>
      <p className="col-span-3 text-center text-[11px] text-[var(--primary-foreground)]/60">نمونه‌ی نمایشی از مسیر ستچی</p>
    </div>
  );
}
