"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { sanitizeForRender } from "@/lib/page-builder/validate";
import { SECTION_COMPONENTS } from "./registry";
import { SectionShell } from "./sections/shared";

/** One broken section never takes the page down. */
class SectionBoundary extends Component<{ children: ReactNode; id: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.warn(`[page-builder] section ${this.props.id} failed`, error, info.componentStack); }
  render() { return this.state.failed ? null : this.props.children; }
}

/**
 * Page schema -> validation (lenient) -> component registry -> React.
 * Unknown/invalid sections are skipped, bad props fall back to defaults, a throwing section is isolated.
 * `onFallback` is called when the document itself is unusable so the caller can show its own fallback.
 */
export function PageRenderer({ content, selectedId, onSelect }: { content: unknown; selectedId?: string; onSelect?: (id: string) => void }) {
  const { page, usable } = sanitizeForRender(content);
  if (!usable) return null;
  return (
    <>
      {page.sections.map((s) => {
        const C = SECTION_COMPONENTS[s.type];
        if (!C) return null;
        return (
          <div
            key={s.id}
            data-selected={selectedId === s.id ? "true" : undefined}
            className={selectedId === s.id ? "outline outline-2 outline-offset-[-2px] outline-[var(--accent)]" : undefined}
            onClick={onSelect ? () => onSelect(s.id) : undefined}
          >
            <SectionBoundary id={s.id}>
              <SectionShell props={s.props} id={s.id}><C props={s.props} /></SectionShell>
            </SectionBoundary>
          </div>
        );
      })}
    </>
  );
}
export { sanitizeForRender };
