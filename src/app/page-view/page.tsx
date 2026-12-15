"use client";

import { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BlockRenderer } from "@/components/cms/BlockRenderer";
import { getPageBySlug, getPostBySlug } from "@/lib/cms/storage";
import type { CmsPage } from "@/lib/cms/types";
import { safeMediaSrc } from "@/lib/safe-url";

function ViewerInner() {
  const sp = useSearchParams();
  const slug = sp.get("slug") || "";
  const [doc, setDoc] = useState<CmsPage | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!slug) {
      setReady(true);
      return;
    }
    const page = getPageBySlug(slug) || getPostBySlug(slug) || null;
    setDoc(page);
    setReady(true);
  }, [slug]);

  if (!ready) {
    return (
      <div className="py-24 text-center text-sm text-[var(--secondary)]">بارگذاری…</div>
    );
  }

  if (!slug || !doc) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center" dir="rtl">
        <h1 className="text-2xl font-bold">صفحه پیدا نشد</h1>
        <p className="mt-2 text-sm text-[var(--secondary)]">
          یا منتشر نشده، یا slug اشتباه است، یا داده CMS روی این مرورگر نیست.
        </p>
        <Link href="/" className="btn btn-cta mt-6 inline-flex px-6 py-2.5 text-sm">
          خانه
        </Link>
      </div>
    );
  }

  const width =
    doc.template === "full-width"
      ? "max-w-5xl"
      : doc.template === "narrow"
        ? "max-w-xl"
        : "max-w-3xl";

  return (
    <article className={`mx-auto ${width} px-4 py-12 sm:py-16`} dir="rtl">
      <p className="mb-2 text-xs text-[var(--secondary)]">
        {new Date(doc.updatedAt).toLocaleDateString("fa-IR")}
      </p>
      {safeMediaSrc(doc.featuredImage) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={safeMediaSrc(doc.featuredImage)}
          alt=""
          className="mb-8 max-h-80 w-full rounded-2xl object-cover"
        />
      )}
      {doc.excerpt && (
        <p className="mb-6 text-lg leading-8 text-[var(--secondary)]">{doc.excerpt}</p>
      )}
      <BlockRenderer blocks={doc.blocks} />
    </article>
  );
}

export default function PageView() {
  return (
    <Suspense fallback={<div className="py-24 text-center text-sm">…</div>}>
      <ViewerInner />
    </Suspense>
  );
}
