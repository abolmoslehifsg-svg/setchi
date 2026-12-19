import Image from "next/image";

/** Sample garment photos in /public/home (SETCHI-branded sample pieces). next/image does not add the basePath to static-export sources. */
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export type SamplePhoto = "tee-black" | "tee-beige" | "hoodie-green" | "hoodie-beige" | "pants-green";
export const SAMPLE_PHOTO_BG = "#EDE8E1"; // the photos' own background, so tiles look seamless

/** A garment photo on its own soft square. `label` is shown under it; decorative photos have empty alt. */
export function PhotoTile({ photo, label, className = "" }: { photo: SamplePhoto; label?: string; className?: string }) {
  return (
    <figure className={`m-0 flex flex-col items-center gap-1 ${className}`}>
      <div className="relative aspect-square w-full overflow-hidden rounded-xl" style={{ background: SAMPLE_PHOTO_BG }}>
        <Image src={`${BASE}/home/${photo}.jpg`} alt="" fill unoptimized sizes="160px" className="object-contain p-1" />
      </div>
      {label && <figcaption className="text-[11px] leading-tight text-[var(--foreground)]">{label}</figcaption>}
    </figure>
  );
}
