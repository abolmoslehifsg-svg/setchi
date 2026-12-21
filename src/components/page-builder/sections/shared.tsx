import type { ReactNode } from "react";
import Link from "next/link";
import { isInternalHref, safeHref } from "@/lib/safe-url";

/** Design-token driven options (no free CSS): each value maps to existing CSS variables / utility classes. */
export const BG_CLASS: Record<string, string> = {
  none: "",
  muted: "section-alt",
  card: "bg-[var(--card)]",
  primary: "bg-[var(--primary)] text-[var(--primary-foreground)]",
};
export const VIS_CLASS: Record<string, string> = { all: "", desktop: "hidden md:block", mobile: "md:hidden" };

export const str = (v: unknown): string => (typeof v === "string" ? v : "");
export const items = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : []);

export function SectionShell({ props, children, id }: { props: Record<string, unknown>; children: ReactNode; id: string }) {
  const cls = [BG_CLASS[str(props.background)] ?? "", VIS_CLASS[str(props.visibility)] ?? ""].filter(Boolean).join(" ");
  return <section data-section-id={id} className={cls || undefined}>{children}</section>;
}

/** Link that stays on the site router for internal paths and is protocol-checked for everything else. */
export function SafeLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const h = safeHref(href || "#");
  if (h === "#") return <span className={className} aria-disabled="true">{children}</span>;
  return isInternalHref(h) ? <Link href={h} className={className}>{children}</Link> : <a href={h} className={className} rel="noopener noreferrer">{children}</a>;
}
export const CONTAINER = "mx-auto max-w-7xl px-4 sm:px-6 lg:px-8";
export const alignClass = (a: unknown) => (a === "center" ? "text-center items-center" : "text-start items-start");
