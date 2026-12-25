"use client";

import { useEffect } from "react";
import { recordVisit } from "@/lib/admin-stats";
import { recordRemoteVisit, type LiveClient } from "@/lib/admin-live-client";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

const ID_KEY = "setchi_visitor_v1";   // random anonymous id (no personal data); UI/analytics preference only
const SENT_KEY = "setchi_visit_sent_v1"; // sessionStorage: one ping per browser session

function visitorId(): string {
  try {
    const old = localStorage.getItem(ID_KEY);
    if (old && /^[A-Za-z0-9_-]{16,64}$/.test(old)) return old;
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    const id = Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 32);
    localStorage.setItem(ID_KEY, id);
    return id;
  } catch {
    return "";
  }
}

export function VisitTracker() {
  useEffect(() => {
    try {
      if (isSupabaseConfigured()) {
        if (window.location.pathname.includes("/admin")) return; // staff browsing is not a visit
        if (sessionStorage.getItem(SENT_KEY)) return;
        const id = visitorId();
        if (!id) return;
        sessionStorage.setItem(SENT_KEY, "1");
        void recordRemoteVisit(getSupabase() as unknown as LiveClient | null, id);
        return;
      }
      recordVisit(); // local demo mode only
    } catch {
      /* never break the site over analytics */
    }
  }, []);
  return null;
}
