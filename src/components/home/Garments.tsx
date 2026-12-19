/**
 * Flat men's-wardrobe illustrations drawn in code (no photos, no network): used by the landing page to show what a
 * wardrobe item and an outfit look like in SETCHI. They are illustrations, not product photos, and are labelled as samples.
 */
export type GarmentKind = "tee" | "hoodie" | "trousers" | "sneaker" | "jacket";

const SHAPES: Record<GarmentKind, { body: string; detail?: string }> = {
  tee: { body: "M20 8 L7 17 L13 27 L20 23 V57 H44 V23 L51 27 L57 17 L44 8 C42 13 37 15 32 15 C27 15 22 13 20 8Z", detail: "M24 9 C26 13 29 15 32 15 C35 15 38 13 40 9" },
  hoodie: { body: "M21 8 L6 19 L11 33 L19 29 V58 H45 V29 L53 33 L58 19 L43 8 C41 12 37 14 32 14 C27 14 23 12 21 8Z", detail: "M25 9 C26 20 38 20 39 9 M26 44 H38 L40 52 H24Z" },
  trousers: { body: "M17 5 H47 L51 59 H36 L32 24 L28 59 H13Z", detail: "M17 11 H47" },
  sneaker: { body: "M4 41 C4 36 12 35 18 33 L25 25 L32 30 C41 32 59 34 60 43 V47 H4Z", detail: "M4 45 H60 M25 25 L27 33 M31 30 L33 35" },
  jacket: { body: "M21 7 L6 18 L10 44 H18 V58 H46 V44 H54 L58 18 L43 7 L32 22Z", detail: "M32 22 V58 M21 7 L32 22 L43 7" },
};

export function Garment({ kind, color, accent = "rgba(0,0,0,.28)", dashed = false, className = "", title }: {
  kind: GarmentKind; color: string; accent?: string; dashed?: boolean; className?: string; title?: string;
}) {
  const s = SHAPES[kind];
  return (
    <svg viewBox="0 0 64 64" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} fill="none">
      <path d={s.body} fill={dashed ? "none" : color} stroke={dashed ? "currentColor" : "none"} strokeWidth={dashed ? 1.6 : 0} strokeDasharray={dashed ? "3 3" : undefined} strokeLinejoin="round" />
      {!dashed && s.detail && <path d={s.detail} stroke={accent} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

/** Brand-consistent sample colours. */
export const SAMPLE = {
  tee: "#F5F1E8", hoodie: "#2F4A3A", trousers: "#6E7A4C", sneaker: "#D97736", jacket: "#252824", tile: "#E9E4D6",
} as const;

/** A wardrobe tile: one garment on a soft square, with its (sample) name. */
export function GarmentTile({ kind, color, label, dashed = false }: { kind: GarmentKind; color: string; label: string; dashed?: boolean }) {
  return (
    <div className={`flex flex-col items-center gap-1 rounded-xl p-2 ${dashed ? "border border-dashed border-[var(--field-border)] text-[var(--secondary)]" : "bg-[var(--muted)] text-[var(--foreground)]"}`}>
      <Garment kind={kind} color={color} dashed={dashed} className="h-12 w-12 sm:h-14 sm:w-14" />
      <span className="text-[11px] leading-tight">{label}</span>
    </div>
  );
}
