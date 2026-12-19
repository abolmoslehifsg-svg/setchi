import Image from "next/image";

/** The three logo files in /public/brand. `light` is the mark for dark backgrounds (footer). */
const FILES = {
  mark: { src: "/brand/logo-mark.png", width: 512, height: 366 },
  "mark-light": { src: "/brand/logo-mark-light.png", width: 512, height: 366 },
  full: { src: "/brand/logo-full.png", width: 809, height: 540 },
} as const;

/** next/image does not add the basePath to unoptimized (static export) sources, so it is added here. */
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export type BrandLogoVariant = keyof typeof FILES;

/**
 * SETCHI logo. `height` is the rendered height in px (width follows the image ratio).
 * Pass `decorative` when the brand name is already written next to it, so screen readers do not read it twice.
 */
export function BrandLogo({ variant = "mark", height = 32, decorative = false, className = "", priority = false }: {
  variant?: BrandLogoVariant; height?: number; decorative?: boolean; className?: string; priority?: boolean;
}) {
  const f = FILES[variant];
  return (
    <Image
      src={`${BASE}${f.src}`}
      width={f.width}
      height={f.height}
      alt={decorative ? "" : "لوگوی ستچی"}
      aria-hidden={decorative || undefined}
      priority={priority}
      className={`w-auto shrink-0 ${className}`}
      style={{ height }}
    />
  );
}
