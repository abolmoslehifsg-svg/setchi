"use client";

import type {
  CmsExportBundle,
  CmsMedia,
  CmsMenu,
  CmsPage,
  CmsPost,
  CmsRevision,
  CmsSettings,
  CmsTerm,
} from "./types";
import { DEFAULT_CMS_SETTINGS, emptyPage, newId, slugify } from "./types";

const PAGES_KEY = "setchi_cms_pages_v2";
const POSTS_KEY = "setchi_cms_posts_v2";
const MENUS_KEY = "setchi_cms_menus_v2";
const MEDIA_KEY = "setchi_cms_media_v2";
const TERMS_KEY = "setchi_cms_terms_v2";
const SETTINGS_KEY = "setchi_cms_settings_v2";
const REVISIONS_KEY = "setchi_cms_revisions_v1";

export const CMS_UPDATED = "setchi-cms-updated";

function notify() {
  try {
    window.dispatchEvent(new Event(CMS_UPDATED));
  } catch {
    /* ignore */
  }
}

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write<T>(key: string, value: T) {
  if (typeof window === "undefined") return;
  localStorage.setItem(key, JSON.stringify(value));
  notify();
}

export function loadSettings(): CmsSettings {
  return { ...DEFAULT_CMS_SETTINGS, ...read<Partial<CmsSettings>>(SETTINGS_KEY, {}) };
}

export function saveSettings(s: CmsSettings) {
  write(SETTINGS_KEY, s);
}

function normalizePage(p: CmsPage): CmsPage {
  return {
    menuOrder: 0,
    template: "default",
    parentId: null,
    status: p.status || "draft",
    blocks: p.blocks || [],
    ...p,
  };
}

export function loadPages(): CmsPage[] {
  return read<CmsPage[]>(PAGES_KEY, []).map(normalizePage);
}

export function savePages(list: CmsPage[]) {
  write(PAGES_KEY, list);
}

export function getPageById(id: string) {
  return loadPages().find((p) => p.id === id);
}

export function getPageBySlug(slug: string) {
  return loadPages().find((p) => p.slug === slug && p.status === "publish");
}

function pushRevision(parentType: "page" | "post", doc: CmsPage) {
  const all = read<CmsRevision[]>(REVISIONS_KEY, []);
  const rev: CmsRevision = {
    id: newId("rev"),
    parentId: doc.id,
    parentType,
    title: doc.title,
    blocks: JSON.parse(JSON.stringify(doc.blocks)),
    createdAt: Date.now(),
    author: doc.author,
  };
  write(REVISIONS_KEY, [rev, ...all].slice(0, 80));
}

export function upsertPage(page: CmsPage, opts?: { revision?: boolean }): CmsPage[] {
  const list = loadPages();
  const i = list.findIndex((p) => p.id === page.id);
  const nextPage = { ...page, updatedAt: Date.now() };
  if (opts?.revision !== false && i >= 0) pushRevision("page", list[i]);
  const next =
    i >= 0 ? list.map((p, idx) => (idx === i ? nextPage : p)) : [nextPage, ...list];
  savePages(next);
  return next;
}

export function removePage(id: string) {
  const next = loadPages().filter((p) => p.id !== id);
  savePages(next);
  return next;
}

export function trashPage(id: string) {
  const next = loadPages().map((p) =>
    p.id === id ? { ...p, status: "trash" as const, updatedAt: Date.now() } : p
  );
  savePages(next);
  return next;
}

export function restorePage(id: string, status: "draft" | "publish" = "draft") {
  const next = loadPages().map((p) =>
    p.id === id ? { ...p, status, updatedAt: Date.now() } : p
  );
  savePages(next);
  return next;
}

export function loadPosts(): CmsPost[] {
  return read<CmsPost[]>(POSTS_KEY, []).map((p) => ({
    ...normalizePage(p),
    tags: p.tags || [],
    categoryIds: p.categoryIds || [],
    sticky: !!p.sticky,
    commentStatus: p.commentStatus || "open",
  })) as CmsPost[];
}

export function savePosts(list: CmsPost[]) {
  write(POSTS_KEY, list);
}

export function getPostBySlug(slug: string) {
  return loadPosts().find((p) => p.slug === slug && p.status === "publish");
}

export function upsertPost(post: CmsPost, opts?: { revision?: boolean }): CmsPost[] {
  const list = loadPosts();
  const i = list.findIndex((p) => p.id === post.id);
  const nextPost = { ...post, updatedAt: Date.now() };
  if (opts?.revision !== false && i >= 0) pushRevision("post", list[i]);
  const next =
    i >= 0 ? list.map((p, idx) => (idx === i ? nextPost : p)) : [nextPost, ...list];
  savePosts(next);
  recountTerms();
  return next;
}

export function removePost(id: string) {
  const next = loadPosts().filter((p) => p.id !== id);
  savePosts(next);
  recountTerms();
  return next;
}

export function trashPost(id: string) {
  const next = loadPosts().map((p) =>
    p.id === id ? { ...p, status: "trash" as const, updatedAt: Date.now() } : p
  );
  savePosts(next);
  return next;
}

export function restorePost(id: string, status: "draft" | "publish" = "draft") {
  const next = loadPosts().map((p) =>
    p.id === id ? { ...p, status, updatedAt: Date.now() } : p
  );
  savePosts(next);
  return next;
}

/** افزودن لینک برگه/نوشته به منوی هدر یا فوتر */
export function addPageToMenu(
  location: "header" | "footer",
  item: { label: string; href: string }
) {
  const menus = loadMenus();
  const menu = menus.find((m) => m.location === location);
  if (!menu) return null;
  const exists = menu.items.some((i) => i.href === item.href);
  if (exists) return menu;
  const newItem = {
    id: newId("mi"),
    label: item.label,
    href: item.href,
    order: menu.items.length,
    type: "page" as const,
  };
  return upsertMenu({ ...menu, items: [...menu.items, newItem] });
}

export function loadTerms(): CmsTerm[] {
  const t = read<CmsTerm[]>(TERMS_KEY, []);
  if (t.length) return t;
  const seed: CmsTerm[] = [
    { id: "cat_style", name: "استایل", slug: "style", taxonomy: "category", count: 0, parentId: null },
    { id: "cat_guide", name: "راهنما", slug: "guide", taxonomy: "category", count: 0, parentId: null },
    { id: "cat_news", name: "اخبار", slug: "news", taxonomy: "category", count: 0, parentId: null },
  ];
  write(TERMS_KEY, seed);
  return seed;
}

export function saveTerms(list: CmsTerm[]) {
  write(TERMS_KEY, list);
}

export function upsertTerm(term: CmsTerm) {
  const list = loadTerms();
  const i = list.findIndex((t) => t.id === term.id);
  const next = i >= 0 ? list.map((t, idx) => (idx === i ? term : t)) : [...list, term];
  saveTerms(next);
  return next;
}

export function removeTerm(id: string) {
  const next = loadTerms().filter((t) => t.id !== id);
  saveTerms(next);
  return next;
}

function recountTerms() {
  const terms = loadTerms();
  const posts = loadPosts().filter((p) => p.status !== "trash");
  const next = terms.map((t) => {
    if (t.taxonomy === "category") {
      return { ...t, count: posts.filter((p) => p.categoryIds.includes(t.id)).length };
    }
    return {
      ...t,
      count: posts.filter((p) => p.tags.map(slugify).includes(t.slug)).length,
    };
  });
  saveTerms(next);
}

export function loadMedia(): CmsMedia[] {
  return read<CmsMedia[]>(MEDIA_KEY, []);
}

export function saveMedia(list: CmsMedia[]) {
  write(MEDIA_KEY, list);
}

export function addMedia(item: CmsMedia) {
  const next = [item, ...loadMedia()];
  saveMedia(next);
  return next;
}

export function removeMedia(id: string) {
  const next = loadMedia().filter((m) => m.id !== id);
  saveMedia(next);
  return next;
}

const DEFAULT_MENUS: CmsMenu[] = [
  {
    id: "menu_header",
    name: "منوی اصلی",
    location: "header",
    items: [
      { id: "mi1", label: "خانه", href: "/", order: 0, type: "custom" },
      { id: "mi2", label: "استایل‌ها", href: "/outfits/", order: 1, type: "custom" },
      { id: "mi3", label: "دستیار", href: "/style-assistant/", order: 2, type: "custom" },
      { id: "mi4", label: "کمد", href: "/wardrobe/", order: 3, type: "custom" },
      { id: "mi5", label: "محصولات", href: "/products/", order: 4, type: "custom" },
    ],
  },
  {
    id: "menu_footer",
    name: "منوی فوتر",
    location: "footer",
    items: [
      { id: "mf1", label: "درباره", href: "/about/", order: 0, type: "custom" },
      { id: "mf2", label: "تماس", href: "/contact/", order: 1, type: "custom" },
    ],
  },
];

export function loadMenus(): CmsMenu[] {
  const m = read<CmsMenu[] | null>(MENUS_KEY, null);
  if (!m || !m.length) return DEFAULT_MENUS.map((x) => ({ ...x, items: [...x.items] }));
  return m;
}

export function saveMenus(list: CmsMenu[]) {
  write(MENUS_KEY, list);
}

export function upsertMenu(menu: CmsMenu) {
  const list = loadMenus();
  const i = list.findIndex((x) => x.id === menu.id);
  const next = i >= 0 ? list.map((x, idx) => (idx === i ? menu : x)) : [...list, menu];
  saveMenus(next);
  return next;
}

export function getMenuByLocation(loc: CmsMenu["location"]) {
  return loadMenus().find((m) => m.location === loc);
}

export function loadRevisions(parentId?: string): CmsRevision[] {
  const all = read<CmsRevision[]>(REVISIONS_KEY, []);
  if (!parentId) return all;
  return all.filter((r) => r.parentId === parentId).sort((a, b) => b.createdAt - a.createdAt);
}

/** بازگردانی بلوک‌ها و عنوان از یک revision روی سند فعلی */
export function applyRevision(revisionId: string): { ok: boolean; error?: string } {
  const all = read<CmsRevision[]>(REVISIONS_KEY, []);
  const rev = all.find((r) => r.id === revisionId);
  if (!rev) return { ok: false, error: "revision پیدا نشد" };
  if (rev.parentType === "page") {
    const page = loadPages().find((p) => p.id === rev.parentId);
    if (!page) return { ok: false, error: "برگه پیدا نشد" };
    upsertPage(
      {
        ...page,
        title: rev.title,
        blocks: JSON.parse(JSON.stringify(rev.blocks)),
        updatedAt: Date.now(),
      },
      { revision: true }
    );
    return { ok: true };
  }
  const post = loadPosts().find((p) => p.id === rev.parentId);
  if (!post) return { ok: false, error: "نوشته پیدا نشد" };
  upsertPost(
    {
      ...post,
      title: rev.title,
      blocks: JSON.parse(JSON.stringify(rev.blocks)),
      updatedAt: Date.now(),
    },
    { revision: true }
  );
  return { ok: true };
}

export function bulkRestorePages(ids: string[], status: "draft" | "publish" = "draft") {
  for (const id of ids) restorePage(id, status);
}

export function bulkRestorePosts(ids: string[], status: "draft" | "publish" = "draft") {
  for (const id of ids) restorePost(id, status);
}

export function exportBundle(): CmsExportBundle {
  return {
    version: 1,
    exportedAt: Date.now(),
    pages: loadPages(),
    posts: loadPosts(),
    media: loadMedia(),
    menus: loadMenus(),
    terms: loadTerms(),
    settings: loadSettings(),
  };
}

export function importBundle(bundle: CmsExportBundle, mode: "replace" | "merge" = "replace") {
  if (!bundle || bundle.version !== 1) throw new Error("فرمت نامعتبر");
  if (mode === "replace") {
    savePages(bundle.pages || []);
    savePosts(bundle.posts || []);
    saveMedia(bundle.media || []);
    saveMenus(bundle.menus || []);
    saveTerms(bundle.terms || []);
    saveSettings({ ...DEFAULT_CMS_SETTINGS, ...(bundle.settings || {}) });
  } else {
    const pages = [...loadPages()];
    for (const p of bundle.pages || []) {
      if (!pages.find((x) => x.id === p.id)) pages.push(p);
    }
    savePages(pages);
    const posts = [...loadPosts()];
    for (const p of bundle.posts || []) {
      if (!posts.find((x) => x.id === p.id)) posts.push(p);
    }
    savePosts(posts);
  }
  notify();
}

export function ensureSamplePage() {
  if (typeof window === "undefined") return;
  if (loadPages().some((p) => p.status !== "trash")) return;
  const sample = emptyPage({
    title: "درباره ستچی (نمونه CMS)",
    slug: "about-cms",
    status: "publish",
    blocks: [
      { id: "b1", type: "heading", level: 1, text: "ستچی از داخل CMS" },
      {
        id: "b2",
        type: "paragraph",
        text: "این برگه مثل Pages وردپرس از پنل مدیریت ساخته شده و روی همین مرورگر ذخیره می‌شود.",
      },
      { id: "b3", type: "button", label: "بازگشت به خانه", href: "/" },
    ],
  });
  upsertPage(sample, { revision: false });
}

export function publicPageHref(slug: string) {
  return `/page-view/?slug=${encodeURIComponent(slug)}`;
}

export function countByStatus<T extends { status: string }>(list: T[]) {
  const c = { all: 0, publish: 0, draft: 0, private: 0, trash: 0 };
  for (const item of list) {
    c.all++;
    if (item.status in c) (c as Record<string, number>)[item.status]++;
  }
  return c;
}
