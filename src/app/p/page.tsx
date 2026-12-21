"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { PageRenderer } from "@/components/page-builder/PageRenderer";
import { fetchPublishedPage, type CmsClient, type PublishedPage } from "@/lib/page-builder/client";
import { sanitizeForRender } from "@/lib/page-builder/validate";
import { getSupabase } from "@/lib/supabase/client";

type State = { phase: "loading" } | { phase: "ok"; page: PublishedPage } | { phase: "missing" } | { phase: "error"; message: string } | { phase: "unconfigured" };

/**
 * Public CMS page: `/p/?slug=<slug>`. Static export: the shell is prebuilt, the PUBLISHED content is fetched at runtime
 * (so publishing needs no deploy). Not server-rendered: crawlers that do not run JavaScript will not see the content (documented limitation).
 * Nothing here can read drafts: the RPC only returns the published revision.
 */
function CmsPage() {
  const slug = useSearchParams().get("slug") ?? "";
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    let alive = true;
    const sb = getSupabase() as unknown as CmsClient | null;
    if (!sb) { setState({ phase: "unconfigured" }); return; }
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) { setState({ phase: "missing" }); return; }
    setState({ phase: "loading" });
    void fetchPublishedPage(sb, slug).then((r) => {
      if (!alive) return;
      if (!r.ok) setState({ phase: "error", message: r.error.message });
      else if (!r.data || !sanitizeForRender(r.data.content).usable) setState({ phase: "missing" });
      else {
        setState({ phase: "ok", page: r.data });
        document.title = r.data.seo_title || r.data.title;
      }
    });
    return () => { alive = false; };
  }, [slug]);

  if (state.phase === "ok") return <PageRenderer content={state.page.content} />;
  const msg =
    state.phase === "loading" ? "در حال بارگذاری…"
    : state.phase === "unconfigured" ? "اتصال به سرور پیکربندی نشده است."
    : state.phase === "error" ? state.message
    : "این صفحه پیدا نشد یا هنوز منتشر نشده است.";
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center" role={state.phase === "loading" ? "status" : undefined}>
      <p className="text-[var(--secondary)]">{msg}</p>
      {state.phase !== "loading" && <Link href="/" className="mt-6 inline-block underline">بازگشت به صفحه اصلی</Link>}
    </div>
  );
}

export default function CmsPageRoute() {
  return <Suspense fallback={null}><CmsPage /></Suspense>;
}
