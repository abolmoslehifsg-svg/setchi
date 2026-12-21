import type { PageContent } from "./types";

/** Minimal slice of the Supabase client (kept structural so tests can fake it). */
export type CmsClient = {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
};

export type CmsError = { kind: "conflict" | "denied" | "invalid" | "not_found" | "network" | "unknown"; message: string };
export type CmsResult<T> = { ok: true; data: T } | { ok: false; error: CmsError };

export function mapCmsError(e: { code?: string; message: string }): CmsError {
  if (e.code === "40001") return { kind: "conflict", message: "این صفحه همزمان توسط کس دیگری ویرایش شده است؛ صفحه را دوباره بارگذاری کن." };
  if (e.code === "42501") return { kind: "denied", message: "دسترسی لازم برای این کار را نداری." };
  if (e.code === "22023" || e.code === "23505" || e.code === "23514") return { kind: "invalid", message: e.message };
  if (e.code === "P0002") return { kind: "not_found", message: "صفحه یا نسخه پیدا نشد." };
  return { kind: "unknown", message: "عملیات انجام نشد." };
}

async function call<T>(c: CmsClient, fn: string, args: Record<string, unknown>): Promise<CmsResult<T>> {
  try {
    const { data, error } = await c.rpc(fn, args);
    if (error) return { ok: false, error: mapCmsError(error) };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: { kind: "network", message: "ارتباط با سرور برقرار نشد." } };
  }
}

export type PublishedPage = {
  slug: string; title: string; seo_title: string | null; seo_description: string | null; og_image: string | null;
  revision_number: number; schema_version: number; published_at: string | null; content: unknown;
};
export type SaveResult = { revision_id: string; revision_number: number; version: number };

/** Public read: only the published revision. Returns data=null when the page does not exist / is not published. */
export const fetchPublishedPage = (c: CmsClient, slug: string) => call<PublishedPage | null>(c, "cms_get_published", { p_slug: slug });
export const createPage = (c: CmsClient, slug: string, title: string, content?: PageContent) =>
  call<string>(c, "cms_create_page", content ? { p_slug: slug, p_title: title, p_content: content } : { p_slug: slug, p_title: title });
export const saveDraft = (c: CmsClient, pageId: string, content: PageContent, expectedVersion: number) =>
  call<SaveResult>(c, "cms_save_draft", { p_page_id: pageId, p_content: content, p_expected_version: expectedVersion });
export const publishPage = (c: CmsClient, pageId: string, expectedVersion: number) =>
  call<{ revision_id: string; revision_number: number }>(c, "cms_publish", { p_page_id: pageId, p_expected_version: expectedVersion });
export const restoreRevision = (c: CmsClient, pageId: string, revisionId: string, publish = false) =>
  call<SaveResult>(c, "cms_restore_revision", { p_page_id: pageId, p_revision_id: revisionId, p_publish: publish });
export const updatePageMeta = (c: CmsClient, pageId: string, m: { title: string; seoTitle: string; seoDescription: string; ogImage: string }) =>
  call<null>(c, "cms_update_page_meta", { p_page_id: pageId, p_title: m.title, p_seo_title: m.seoTitle, p_seo_description: m.seoDescription, p_og_image: m.ogImage });
export const archivePage = (c: CmsClient, pageId: string, archived: boolean) => call<null>(c, "cms_archive_page", { p_page_id: pageId, p_archived: archived });
