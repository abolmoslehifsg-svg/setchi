"use client";

import Image, { type ImageProps } from "next/image";
import { useCallback, useState } from "react";

/**
 * Branded inline fallback (no CDN, works offline, keeps the 4:5 portrait ratio of product/outfit cards).
 * It replaces the former empty grey picture so a missing photo still looks intentional.
 */
export const IMAGE_PLACEHOLDER =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500" viewBox="0 0 400 500" role="img" aria-label="SETCHI">' +
      '<rect width="400" height="500" fill="#f1ece4"/>' +
      '<rect x="24" y="24" width="352" height="452" rx="18" fill="none" stroke="#c9bfae" stroke-width="2" stroke-dasharray="6 8"/>' +
      '<path d="M150 300l36-44 30 34 22-22 40 32H150z" fill="#c9bfae"/><circle cx="176" cy="226" r="16" fill="#c9bfae"/>' +
      '<text x="200" y="370" text-anchor="middle" font-family="sans-serif" font-size="26" font-weight="700" letter-spacing="6" fill="#8a7f6d">SETCHI</text></svg>'
  );

/** A usable image reference is a non-empty https URL, an absolute/relative site path or an inline data:image URI. */
export function isUsableImageSrc(src: unknown): boolean {
  if (typeof src === "object" && src !== null) return true; // static import object
  if (typeof src !== "string") return false;
  const s = src.trim();
  if (!s || /\s/.test(s)) return false;
  return /^(https:\/\/|\/|data:image\/)/i.test(s);
}

/**
 * Drop-in replacement for next/image: an invalid reference, or a source that fails to load (CDN down, deleted file,
 * blocked host), shows the branded placeholder instead of a broken-image icon. The load error is also detected for
 * images that failed BEFORE React hydrated (the onError event was missed): the ref callback checks `complete`.
 * Seed products still use Unsplash URLs; see docs/REMAINING_ISSUES.md for hosting them yourself.
 */
export default function SafeImage({ src, alt, onError, ...rest }: ImageProps) {
  const [failedSrc, setFailedSrc] = useState<unknown>(null);
  const failed = failedSrc === src || !isUsableImageSrc(src);
  const check = useCallback(
    (el: HTMLImageElement | null) => {
      if (el && el.complete && el.naturalWidth === 0 && el.getAttribute("src")) setFailedSrc(src);
    },
    [src]
  );
  return (
    <Image
      {...rest}
      ref={check}
      alt={alt}
      src={failed ? IMAGE_PLACEHOLDER : src}
      unoptimized={failed || rest.unoptimized}
      onError={(e) => {
        setFailedSrc(src);
        onError?.(e);
      }}
    />
  );
}
