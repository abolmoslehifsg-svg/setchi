"use client";

import { useEffect } from "react";
import { recordVisit } from "@/lib/admin-stats";

export function VisitTracker() {
  useEffect(() => {
    try {
      recordVisit();
    } catch {
      /* ignore */
    }
  }, []);
  return null;
}
