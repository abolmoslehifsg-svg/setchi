import { newSection } from "./validate";
import type { PageContent, SectionConfig } from "./types";

/** Pure, immutable editing operations used by the (future) structure panel and by the AI patch applier. */
const ids = (p: PageContent) => p.sections.map((s) => s.id);
const upd = (p: PageContent, sections: SectionConfig[]): PageContent => ({ ...p, sections });

export function addSection(p: PageContent, type: string, at?: number): PageContent {
  const s = newSection(type, ids(p));
  const i = at === undefined ? p.sections.length : Math.max(0, Math.min(at, p.sections.length));
  return upd(p, [...p.sections.slice(0, i), s, ...p.sections.slice(i)]);
}
export function removeSection(p: PageContent, id: string): PageContent { return upd(p, p.sections.filter((s) => s.id !== id)); }
export function moveSection(p: PageContent, id: string, to: number): PageContent {
  const from = p.sections.findIndex((s) => s.id === id);
  if (from < 0) return p;
  const list = [...p.sections];
  const [s] = list.splice(from, 1);
  list.splice(Math.max(0, Math.min(to, list.length)), 0, s);
  return upd(p, list);
}
export function duplicateSection(p: PageContent, id: string): PageContent {
  const i = p.sections.findIndex((s) => s.id === id);
  if (i < 0) return p;
  const copy = newSection(p.sections[i].type, ids(p));
  const dup: SectionConfig = { ...copy, enabled: p.sections[i].enabled, name: p.sections[i].name ? `${p.sections[i].name} (کپی)` : undefined, props: structuredClone(p.sections[i].props) };
  return upd(p, [...p.sections.slice(0, i + 1), dup, ...p.sections.slice(i + 1)]);
}
export function setEnabled(p: PageContent, id: string, enabled: boolean): PageContent { return upd(p, p.sections.map((s) => (s.id === id ? { ...s, enabled } : s))); }
export function renameSection(p: PageContent, id: string, name: string): PageContent { return upd(p, p.sections.map((s) => (s.id === id ? { ...s, name: name.slice(0, 80) || undefined } : s))); }
export function setProps(p: PageContent, id: string, props: Record<string, unknown>): PageContent {
  return upd(p, p.sections.map((s) => (s.id === id ? { ...s, props: { ...s.props, ...props } } : s)));
}
