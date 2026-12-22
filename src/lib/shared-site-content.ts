import type { SiteContent } from "@/lib/site-content";
import { mapCmsError, type CmsClient, type CmsError, type CmsResult } from "@/lib/page-builder/client";

/**
 * Shared (Supabase) site settings. They live in the EXISTING CMS tables: the published revision of the cms_pages row with slug
 * "site-settings", under `content.settings`. Public read = cms_get_published(slug); admin write = cms_publish_site_settings
 * (atomic, admin-only, validated again in SQL by cms_validate_site_settings). The rules below mirror the SQL; the SQL is the authority.
 */
export const SITE_SETTINGS_SLUG = "site-settings";

/** Keep in sync with the key list in supabase/migrations/20261230_cms_site_settings.sql (a test compares them). */
export const SITE_SETTING_STRING_KEYS = [
  "brandName", "brandNameFa", "heroEyebrow", "heroTitleLine1", "heroTitleHighlight", "heroTitleLine2", "heroLead", "heroImage",
  "ctaPrimaryLabel", "ctaPrimaryHref", "ctaSecondaryLabel", "ctaSecondaryHref", "featuredTitle", "featuredSubtitle", "stepsTitle", "stepsSubtitle",
  "categoriesTitle", "categoriesSubtitle", "popularTitle", "popularSubtitle", "aboutEyebrow", "aboutTitle", "aboutBody", "aboutImage", "aboutCtaLabel",
  "aboutCtaHref", "footerBlurb", "footerTagline", "telegramUrl", "telegramLabel", "contactEmail", "contactPhone",
  "colorBackground", "colorForeground", "colorAccent", "colorPrimary", "bodyFontId", "displayFontId",
] as const satisfies readonly (keyof SiteContent)[];
export type SiteSettingStringKey = (typeof SITE_SETTING_STRING_KEYS)[number];

const STRING_KEYS = new Set<string>(SITE_SETTING_STRING_KEYS);
const LINK_RE = /^(\/[^\s/][^\s]*|\/|https:\/\/[^\s]+)$/;
const LINK_KEYS = new Set(["ctaPrimaryHref", "ctaSecondaryHref", "aboutCtaHref", "heroImage", "aboutImage"]);
const MARKUP_RE = /<\s*\/?\s*[a-z!]/i;
const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/;
const TELEGRAM_RE = /^https:\/\/(t\.me|telegram\.me|telegram\.dog)\/\S*$/i;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Problem with one string setting, or null. */
function stringProblem(key: string, v: unknown): string | null {
  if (typeof v !== "string") return `${key}: باید متن باشد`;
  if (v.length > 2000) return `${key}: بیش از حد طولانی است`;
  if (MARKUP_RE.test(v)) return `${key}: کد/تگ HTML مجاز نیست`;
  if (LINK_KEYS.has(key) && v !== "" && !LINK_RE.test(v)) return `${key}: فقط آدرس https یا مسیر داخل سایت (بدون javascript:، data: یا //)`;
  if (key === "telegramUrl" && v !== "" && !TELEGRAM_RE.test(v)) return "telegramUrl: فقط لینک https تلگرام (t.me)";
  if (key === "contactEmail" && v !== "" && (v.length > 254 || !EMAIL_RE.test(v))) return "contactEmail: ایمیل معتبر نیست";
  if (key === "contactPhone" && v !== "") {
    const digits = v.replace(/\D/g, "").length;
    if (!/^\+?[0-9\s().-]{7,24}$/.test(v) || digits < 7 || digits > 15) return "contactPhone: شمارهٔ تماس معتبر نیست";
  }
  if (key.startsWith("color") && v !== "" && !/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v)) return `${key}: رنگ باید مثل #172B2A باشد`;
  if ((key === "bodyFontId" || key === "displayFontId") && !/^[a-z0-9-]{0,40}$/.test(v)) return `${key}: شناسهٔ فونت نامعتبر است`;
  return null;
}

function rowProblems(label: string, row: unknown, keys: readonly string[], linkKeys: readonly string[]): string[] {
  if (!isObj(row)) return [`${label}: باید یک شیء باشد`];
  const out: string[] = [];
  for (const [k, v] of Object.entries(row)) {
    if (!keys.includes(k)) out.push(`${label}.${k}: فیلد ناشناخته`);
    else if (typeof v !== "string" || v.length > 600 || MARKUP_RE.test(v)) out.push(`${label}.${k}: مقدار نامعتبر`);
    else if (k === "id" && !/^[A-Za-z0-9_-]{1,64}$/.test(v)) out.push(`${label}.id: شناسهٔ نامعتبر`);
    else if (linkKeys.includes(k) && v !== "" && !LINK_RE.test(v)) out.push(`${label}.${k}: فقط https یا مسیر داخل سایت`);
  }
  return out;
}

/** Same rules as cms_validate_site_settings. Returns human-readable problems (empty = valid). */
export function validateSiteSettings(input: unknown): string[] {
  if (!isObj(input)) return ["تنظیمات باید یک شیء باشد"];
  const out: string[] = [];
  if (JSON.stringify(input).length > 60000) out.push("حجم تنظیمات بیش از حد است");
  for (const [k, v] of Object.entries(input)) {
    if (k === "steps") {
      if (!Array.isArray(v) || v.length > 12) out.push("steps: حداکثر ۱۲ مرحله");
      else v.forEach((s, i) => out.push(...rowProblems(`steps[${i}]`, s, ["num", "title", "desc"], [])));
    } else if (k === "categories") {
      if (!Array.isArray(v) || v.length > 24) out.push("categories: حداکثر ۲۴ کارت");
      else v.forEach((s, i) => out.push(...rowProblems(`categories[${i}]`, s, ["id", "title", "desc", "image", "href"], ["image", "href"])));
    } else if (STRING_KEYS.has(k)) {
      const p = stringProblem(k, v);
      if (p) out.push(p);
    } else out.push(`${k}: تنظیم ناشناخته`);
  }
  return out;
}

/** The subset of a SiteContent that is shared/published (only known keys). */
export function pickSiteSettings(c: SiteContent): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of SITE_SETTING_STRING_KEYS) out[k] = c[k];
  out.steps = c.steps.map((s) => ({ num: s.num, title: s.title, desc: s.desc }));
  out.categories = c.categories.map((x) => ({ id: x.id, title: x.title, desc: x.desc, image: x.image, href: x.href }));
  return out;
}

/**
 * Defensive read of PUBLISHED data before it reaches the UI: every field is validated on its own and an invalid one is dropped
 * (the code default is used instead), so a bad value can never break or poison a public page.
 */
export function sanitizePublishedSettings(raw: unknown): Partial<SiteContent> {
  if (!isObj(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (STRING_KEYS.has(k)) {
      if (stringProblem(k, v) === null) out[k] = v;
    } else if ((k === "steps" || k === "categories") && Array.isArray(v) && validateSiteSettings({ [k]: v }).length === 0 && v.length > 0) {
      out[k] = v;
    }
  }
  return out as Partial<SiteContent>;
}

export type SharedFetch =
  | { status: "ok"; settings: Partial<SiteContent>; revision: number }
  | { status: "empty" }
  | { status: "unavailable"; error: CmsError };

/** Public read of the published settings. "empty" = nothing published yet (code defaults apply); "unavailable" = could not be read. */
export async function fetchSharedSiteContent(c: CmsClient): Promise<SharedFetch> {
  try {
    const { data, error } = await c.rpc("cms_get_published", { p_slug: SITE_SETTINGS_SLUG });
    if (error) return { status: "unavailable", error: mapCmsError(error) };
    if (data == null) return { status: "empty" };
    const page = data as { revision_number?: unknown; content?: { settings?: unknown } };
    const settings = page.content && isObj(page.content) ? page.content.settings : undefined;
    if (!isObj(settings)) return { status: "empty" };
    return { status: "ok", settings: sanitizePublishedSettings(settings), revision: Number(page.revision_number) || 0 };
  } catch {
    return { status: "unavailable", error: { kind: "network", message: "ارتباط با سرور برقرار نشد." } };
  }
}

/** Admin publish. Succeeds only when the database confirms it (admin role, validation and revision check all happen server-side). */
export async function publishSharedSiteContent(
  c: CmsClient,
  content: SiteContent,
  expectedRevision: number
): Promise<CmsResult<{ revision_number: number }>> {
  const settings = pickSiteSettings(content);
  const problems = validateSiteSettings(settings);
  if (problems.length) return { ok: false, error: { kind: "invalid", message: problems.join(" | ") } };
  try {
    const { data, error } = await c.rpc("cms_publish_site_settings", { p_settings: settings, p_expected_revision: expectedRevision });
    if (error) return { ok: false, error: mapCmsError(error) };
    const n = Number((data as { revision_number?: unknown } | null)?.revision_number);
    if (!Number.isFinite(n) || n < 1) return { ok: false, error: { kind: "unknown", message: "پاسخ سرور نامعتبر بود؛ انتشار تأیید نشد." } };
    return { ok: true, data: { revision_number: n } };
  } catch {
    return { ok: false, error: { kind: "network", message: "ارتباط با سرور برقرار نشد؛ چیزی منتشر نشد." } };
  }
}
