import { safeHref, safeMediaSrc } from "@/lib/safe-url";
import { isKnownSectionType, SECTION_DEFS } from "./registry-defs";
import { MAX_SECTIONS, PAGE_SCHEMA_VERSION, type FieldDef, type PageContent, type SectionConfig, type ValidationIssue } from "./types";

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const BASE_PATH_FREE = (s: string) => s; // hrefs are stored base-path free; Link adds the base path

/** Validates one field value; returns the sanitized value (or the default) and records problems. */
function cleanField(f: FieldDef, raw: unknown, dflt: unknown, path: string, issues: ValidationIssue[]): unknown {
  const bad = (message: string) => { issues.push({ path, message }); return dflt; };
  if (raw === undefined || raw === null) return dflt;
  switch (f.kind) {
    case "text":
    case "textarea": {
      if (typeof raw !== "string") return bad("باید متن باشد");
      if (raw.length > f.max) return bad(`حداکثر ${f.max} نویسه`);
      if (f.kind === "text" && /[\r\n]/.test(raw)) return bad("متن تک‌خطی است");
      return raw;
    }
    case "url": {
      if (typeof raw !== "string") return bad("باید آدرس باشد");
      const v = raw.trim();
      if (!v) return "";
      if (v.length > (f.max ?? 2048)) return bad("آدرس خیلی طولانی است");
      if (safeHref(v) === "#" && v !== "#") return bad("پروتکل آدرس مجاز نیست");
      return BASE_PATH_FREE(v);
    }
    case "image": {
      if (typeof raw !== "string") return bad("باید آدرس تصویر باشد");
      const v = raw.trim();
      if (!v) return "";
      if (v.length > (f.max ?? 2048)) return bad("آدرس تصویر خیلی طولانی است");
      if (!safeMediaSrc(v)) return bad("آدرس تصویر مجاز نیست");
      return v;
    }
    case "select": {
      if (typeof raw !== "string" || !f.options.some((o) => o.value === raw)) return bad("مقدار مجاز نیست");
      return raw;
    }
    case "number": {
      if (typeof raw !== "number" || !Number.isFinite(raw)) return bad("باید عدد باشد");
      if (raw < f.min || raw > f.max) return bad(`بین ${f.min} و ${f.max}`);
      return Math.round(raw);
    }
    case "boolean":
      return typeof raw === "boolean" ? raw : bad("باید درست/نادرست باشد");
    case "list": {
      if (!Array.isArray(raw)) return bad("باید فهرست باشد");
      if (raw.length > f.maxItems) { issues.push({ path, message: `حداکثر ${f.maxItems} مورد` }); }
      return raw.slice(0, f.maxItems).map((item, i) => {
        if (!isObj(item)) { issues.push({ path: `${path}[${i}]`, message: "مورد نامعتبر" }); return null; }
        const out: Record<string, unknown> = {};
        for (const sf of f.itemFields) out[sf.key] = cleanField(sf, item[sf.key], sf.kind === "list" ? [] : sf.kind === "number" ? sf.min : sf.kind === "boolean" ? false : "", `${path}[${i}].${sf.key}`, issues);
        return out;
      }).filter((x): x is Record<string, unknown> => x !== null);
    }
  }
}

/** Cleans the props of one section against its definition: unknown keys dropped, bad values replaced by defaults (and reported). */
export function cleanProps(type: string, raw: unknown, pathPrefix: string, issues: ValidationIssue[]): Record<string, unknown> {
  const def = SECTION_DEFS[type];
  const src = isObj(raw) ? raw : {};
  if (raw !== undefined && !isObj(raw)) issues.push({ path: pathPrefix, message: "props باید آبجکت باشد" });
  const out: Record<string, unknown> = {};
  for (const f of def.fields) out[f.key] = cleanField(f, src[f.key], def.defaults[f.key], `${pathPrefix}.${f.key}`, issues);
  for (const k of Object.keys(src)) if (!def.fields.some((f) => f.key === k)) issues.push({ path: `${pathPrefix}.${k}`, message: "ویژگی ناشناخته (حذف شد)" });
  return out;
}

export type StrictResult = { ok: true; page: PageContent } | { ok: false; issues: ValidationIssue[] };

/** STRICT: used before saving/publishing. Any problem (unknown type, duplicate id, bad prop) rejects the page. */
export function validatePage(input: unknown): StrictResult {
  const issues: ValidationIssue[] = [];
  if (!isObj(input)) return { ok: false, issues: [{ path: "", message: "محتوا باید آبجکت باشد" }] };
  const version = input.schemaVersion === undefined ? PAGE_SCHEMA_VERSION : input.schemaVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) issues.push({ path: "schemaVersion", message: "نسخه نامعتبر" });
  else if (version > PAGE_SCHEMA_VERSION) issues.push({ path: "schemaVersion", message: `نسخهٔ ${version} جدیدتر از نسخهٔ پشتیبانی‌شده است` });
  if (!Array.isArray(input.sections)) return { ok: false, issues: [...issues, { path: "sections", message: "sections باید فهرست باشد" }] };
  if (input.sections.length > MAX_SECTIONS) issues.push({ path: "sections", message: `حداکثر ${MAX_SECTIONS} بخش` });
  const seen = new Set<string>();
  const sections: SectionConfig[] = [];
  input.sections.forEach((s, i) => {
    const p = `sections[${i}]`;
    if (!isObj(s)) { issues.push({ path: p, message: "بخش نامعتبر" }); return; }
    const id = s.id;
    if (typeof id !== "string" || !ID_RE.test(id)) issues.push({ path: `${p}.id`, message: "شناسهٔ بخش نامعتبر" });
    else if (seen.has(id)) issues.push({ path: `${p}.id`, message: `شناسهٔ تکراری ${id}` });
    else seen.add(id);
    if (!isKnownSectionType(s.type)) { issues.push({ path: `${p}.type`, message: `نوع بخش مجاز نیست: ${String(s.type)}` }); return; }
    if (s.enabled !== undefined && typeof s.enabled !== "boolean") issues.push({ path: `${p}.enabled`, message: "باید درست/نادرست باشد" });
    if (s.name !== undefined && (typeof s.name !== "string" || s.name.length > 80)) issues.push({ path: `${p}.name`, message: "نام حداکثر ۸۰ نویسه" });
    const props = cleanProps(s.type, s.props, `${p}.props`, issues);
    sections.push({ id: String(id), type: s.type, enabled: s.enabled !== false, name: typeof s.name === "string" ? s.name : undefined, props });
  });
  if (issues.length) return { ok: false, issues };
  return { ok: true, page: { schemaVersion: PAGE_SCHEMA_VERSION, sections } };
}

export type LenientResult = { page: PageContent; issues: ValidationIssue[]; usable: boolean };

/**
 * LENIENT: used by the public renderer. A bad section is skipped (with an issue) instead of breaking the page; unknown types are
 * skipped; invalid props fall back to defaults. `usable` is false when the document itself is unreadable (caller shows its fallback).
 */
export function sanitizeForRender(input: unknown): LenientResult {
  const issues: ValidationIssue[] = [];
  const empty: PageContent = { schemaVersion: PAGE_SCHEMA_VERSION, sections: [] };
  if (!isObj(input) || !Array.isArray(input.sections)) return { page: empty, issues: [{ path: "", message: "ساختار صفحه نامعتبر است" }], usable: false };
  if (typeof input.schemaVersion === "number" && input.schemaVersion > PAGE_SCHEMA_VERSION) {
    return { page: empty, issues: [{ path: "schemaVersion", message: "نسخهٔ محتوا جدیدتر از این وب‌سایت است" }], usable: false };
  }
  const seen = new Set<string>();
  const sections: SectionConfig[] = [];
  input.sections.slice(0, MAX_SECTIONS).forEach((s, i) => {
    const p = `sections[${i}]`;
    if (!isObj(s) || typeof s.id !== "string" || !ID_RE.test(s.id) || seen.has(s.id) || !isKnownSectionType(s.type)) {
      issues.push({ path: p, message: "بخش نامعتبر یا ناشناخته نادیده گرفته شد" });
      return;
    }
    seen.add(s.id);
    if (s.enabled === false) return;
    sections.push({ id: s.id, type: s.type, enabled: true, name: typeof s.name === "string" ? s.name : undefined, props: cleanProps(s.type, s.props, `${p}.props`, issues) });
  });
  return { page: { schemaVersion: PAGE_SCHEMA_VERSION, sections }, issues, usable: true };
}

/** Upgrades older documents to the current schema (v1 is current; the hook exists so future versions have a defined path). */
export function migratePage(input: unknown): unknown {
  if (!isObj(input)) return input;
  const v = typeof input.schemaVersion === "number" ? input.schemaVersion : 1;
  return v === PAGE_SCHEMA_VERSION ? { ...input, schemaVersion: v } : input;
}

/** Creates a new section with a unique id, defaults from its definition. */
export function newSection(type: string, existingIds: string[]): SectionConfig {
  if (!isKnownSectionType(type)) throw new Error(`unknown section type ${type}`);
  let n = existingIds.length + 1;
  let id = `${type}-${n}`;
  while (existingIds.includes(id)) id = `${type}-${++n}`;
  return { id, type, enabled: true, props: { ...SECTION_DEFS[type].defaults } };
}
