"use client";

import { useEffect, useState } from "react";
import { sanitizeHtml } from "@/lib/sanitize";

/**
 * Renders author-supplied HTML after sanitising it (see `sanitizeHtml`). Renders nothing on the
 * server; the content is client-only anyway (it lives in browser storage).
 */
export function SafeHtml({ html, className }: { html: string; className?: string }) {
  const [clean, setClean] = useState("");

  useEffect(() => {
    setClean(sanitizeHtml(html));
  }, [html]);

  return <div className={className} dangerouslySetInnerHTML={{ __html: clean }} />;
}
