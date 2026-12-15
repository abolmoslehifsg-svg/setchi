"use client";

import Link from "next/link";
import type { CmsBlock } from "@/lib/cms/types";
import { safeHref, safeMediaSrc } from "@/lib/safe-url";
import { SafeHtml } from "./SafeHtml";

export function BlockRenderer({ blocks }: { blocks: CmsBlock[] }) {
  return (
    <div className="cms-blocks space-y-6 text-right" dir="rtl">
      {blocks.map((b) => {
        switch (b.type) {
          case "heading": {
            const Tag = (`h${b.level}` as "h1" | "h2" | "h3");
            const cls =
              b.level === 1
                ? "text-3xl font-bold tracking-tight"
                : b.level === 2
                  ? "text-2xl font-semibold"
                  : "text-xl font-semibold";
            return (
              <Tag key={b.id} className={cls}>
                {b.text}
              </Tag>
            );
          }
          case "paragraph":
            return (
              <p key={b.id} className="leading-8 text-[var(--foreground)]/90 whitespace-pre-wrap">
                {b.text}
              </p>
            );
          case "image":
            return (
              <figure key={b.id} className="overflow-hidden rounded-2xl border border-[var(--border)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={safeMediaSrc(b.src)} alt={b.alt || ""} className="w-full object-cover max-h-[480px]" />
                {b.caption && (
                  <figcaption className="px-4 py-2 text-sm text-[var(--secondary)]">
                    {b.caption}
                  </figcaption>
                )}
              </figure>
            );
          case "button":
            return (
              <div key={b.id}>
                <Link href={safeHref(b.href)} className="btn btn-cta inline-flex px-6 py-2.5 text-sm">
                  {b.label}
                </Link>
              </div>
            );
          case "quote":
            return (
              <blockquote
                key={b.id}
                className="border-r-4 border-[var(--accent)] pr-4 text-lg italic text-[var(--secondary)]"
              >
                {b.text}
                {b.cite && <footer className="mt-2 text-sm not-italic">— {b.cite}</footer>}
              </blockquote>
            );
          case "divider":
            return <hr key={b.id} className="border-[var(--border)]" />;
          case "list": {
            const ListTag = b.ordered ? "ol" : "ul";
            return (
              <ListTag
                key={b.id}
                className={`pr-5 space-y-1 ${b.ordered ? "list-decimal" : "list-disc"}`}
              >
                {(b.items || []).map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ListTag>
            );
          }
          case "html":
            return (
              <SafeHtml key={b.id} className="prose prose-sm max-w-none" html={b.html} />
            );
          case "gallery": {
            const cols = b.columns || 3;
            const grid =
              cols === 2
                ? "grid-cols-2"
                : cols === 4
                  ? "grid-cols-2 sm:grid-cols-4"
                  : "grid-cols-2 sm:grid-cols-3";
            return (
              <div key={b.id} className={`grid ${grid} gap-3`}>
                {(b.images || [])
                  .filter((im) => safeMediaSrc(im.src))
                  .map((im, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={i}
                      src={safeMediaSrc(im.src)}
                      alt={im.alt || ""}
                      className="aspect-square w-full rounded-xl object-cover border border-[var(--border)]"
                    />
                  ))}
              </div>
            );
          }
          case "video":
            return (
              <figure key={b.id} className="overflow-hidden rounded-2xl border border-[var(--border)]">
                <video
                  src={safeMediaSrc(b.src)}
                  poster={safeMediaSrc(b.poster) || undefined}
                  controls
                  className="w-full max-h-[480px] bg-black"
                />
                {b.caption && (
                  <figcaption className="px-4 py-2 text-sm text-[var(--secondary)]">
                    {b.caption}
                  </figcaption>
                )}
              </figure>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
