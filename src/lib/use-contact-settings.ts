"use client";

import { useEffect, useState } from "react";
import { hasAnyContact, resolveContact, type ContactSettings } from "@/lib/contact-settings";
import { DEFAULT_SITE_CONTENT, ensureSharedSiteContentLoaded, loadSiteContent, SITE_CONTENT_UPDATED_EVENT } from "@/lib/site-content";

/** Canonical contact settings for every public page (same shared CMS source as Footer/home). Starts from the defaults, then syncs. */
export function useContactSettings(): ContactSettings & { any: boolean } {
  const [s, setS] = useState<ContactSettings>(() => resolveContact(DEFAULT_SITE_CONTENT));
  useEffect(() => {
    const sync = () => setS(resolveContact(loadSiteContent()));
    sync();
    ensureSharedSiteContentLoaded();
    window.addEventListener(SITE_CONTENT_UPDATED_EVENT, sync);
    return () => window.removeEventListener(SITE_CONTENT_UPDATED_EVENT, sync);
  }, []);
  return { ...s, any: hasAnyContact(s) };
}
