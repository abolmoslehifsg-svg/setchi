"use client";

import { useEffect } from "react";
import { recordVisit } from "@/lib/admin-stats";

export function VisitTracker() {
  useEffect(() => {
    try {
      recordVisit();
    } catch {
      /* never break the site over analytics */
    }
  }, []);
  return null;
}
