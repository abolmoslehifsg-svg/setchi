"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";

/** Inline placeholder: works offline and does not depend on any CDN. */
export const IMAGE_PLACEHOLDER =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500" viewBox="0 0 400 500"><rect width="400" height="500" fill="#e5e7eb"/><path d="M130 330l50-60 40 45 30-30 50 45H130z" fill="#9ca3af"/><circle cx="160" cy="210" r="22" fill="#9ca3af"/></svg>'
  );

/**
 * Drop-in replacement for next/image: if the source fails to load (CDN down, deleted file, blocked host)
 * the card shows a local placeholder instead of a broken-image icon. Seed products still use Unsplash URLs;
 * see docs/REMAINING_ISSUES.md for hosting them yourself.
 */
export default function SafeImage({ src, alt, onError, ...rest }: ImageProps) {
  const [failedSrc, setFailedSrc] = useState<unknown>(null);
  const failed = failedSrc === src;
  return (
    <Image
      {...rest}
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
