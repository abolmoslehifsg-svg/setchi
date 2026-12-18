"use client";

import { useState } from "react";
import Image from "next/image";
import aboutFallback from "@/assets/about-store.svg";
import { resolveHeroImage } from "@/lib/hero-image";

/**
 * Image of the "about" section. An empty / unusable configured value, or one that fails to load, falls back to the bundled
 * local illustration, so the section is never an empty box. The bundled asset is served through Next's static media
 * pipeline, so it follows the configured base path.
 */
export function AboutImage({ src, alt }: { src: unknown; alt: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const configured = resolveHeroImage(src);
  const usable = configured && configured !== failed ? configured : null;
  return (
    <Image
      src={usable ?? aboutFallback}
      alt={alt}
      fill
      unoptimized
      className="object-cover transition-transform duration-700 hover:scale-[1.03]"
      sizes="(max-width: 1024px) 100vw, 50vw"
      onError={() => { if (configured) setFailed(configured); }}
    />
  );
}
