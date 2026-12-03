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
    ...p,
    menuOrder: p.menuOrder ?? 0,
    template: p.template || "default",
    parentId: p.parentId ?? null,
    status: p.status || "draft",
    blocks: p.blocks || [],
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
  const i = list.findIndex((x) => x.id === page.id);
  const next = { ...normalizePage(page), updatedAt: Date.now() };
  if (opts?.revision !== false) pushRevision("page", next);
  if (i >= 0) list[i] = next;
  else list.push(next);
  savePages(list);
  return list;
}

export function trashPage(id: string) {
  const list = loadPages();
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return;
  list[i] = { ...list[i], status: "trash", updatedAt: Date.now() };
  savePages(list);
}

export function restorePage(id: string, status: CmsPage["status"] = "draft") {
  const list = loadPages();
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return;
  list[i] = { ...list[i], status, updatedAt: Date.now() };
  savePages(list);
}

export function removePage(id: string) {
  savePages(loadPages().filter((p) => p.id !== id));
}

export function bulkRestorePages(ids: string[], status: CmsPage["status"] = "draft") {
  const set = new Set(ids);
  savePages(
    loadPages().map((p) =>
      set.has(p.id) && p.status === "trash" ? { ...p, status, updatedAt: Date.now() } : p
    )
  );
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

export function upsertPost(post: CmsPost, opts?: { revision?: boolean }): CmsPost[] {
  const list = loadPosts();
  const i = list.findIndex((x) => x.id === post.id);
  const next = {
    ...post,
    menuOrder: post.menuOrder ?? 0,
    template: post.template || "default",
    tags: post.tags || [],
    categoryIds: post.categoryIds || [],
    commentStatus: post.commentStatus || "open",
    updatedAt: Date.now(),
  };
  if (opts?.revision !== false) pushRevision("post", next);
  if (i >= 0) list[i] = next;
  else list.push(next);
  savePosts(list);
  return list;
}

export function trashPost(id: string) {
  const list = loadPosts();
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return;
  list[i] = { ...list[i], status: "trash", updatedAt: Date.now() };
  savePosts(list);
}

export function restorePost(id: string, status: CmsPost["status"] = "draft") {
  const list = loadPosts();
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return;
  list[i] = { ...list[i], status, updatedAt: Date.now() };
  savePosts(list);
}

export function removePost(id: string) {
  savePosts(loadPosts().filter((p) => p.id !== id));
}

export function bulkRestorePosts(ids: string[], status: CmsPost["status"] = "draft") {
  const set = new Set(ids);
  savePosts(
    loadPosts().map((p) =>
      set.has(p.id) && p.status === "trash" ? { ...p, status, updatedAt: Date.now() } : p
    )
  );
}

export function countByStatus(list: { status: string }[]) {
  const counts = { all: list.length, publish: 0, draft: 0, private: 0, trash: 0 };
  for (const item of list) {
    if (item.status in counts) (counts as Record<string, number>)[item.status]++;
  }
  return counts;
}

export function publicPageHref(slug: string) {
  return `/page-view/?slug=${encodeURIComponent(slug)}`;
}

export function loadMenus(): CmsMenu[] {
  return read<CmsMenu[]>(MENUS_KEY, []);
}

export function saveMenus(list: CmsMenu[]) {
  write(MENUS_KEY, list);
}

export function getMenuByLocation(location: CmsMenu["location"]) {
  return loadMenus().find((m) => m.location === location);
}

export function addPageToMenu(
  location: "header" | "footer",
  item: { label: string; href: string }
) {
  const menus = loadMenus();
  let menu = menus.find((m) => m.location === location);
  if (!menu) {
    menu = {
      id: newId("menu"),
      name: location === "header" ? "هدر" : "فوتر",
      location,
      items: [],
    };
    menus.push(menu);
  }
  menu.items = [
    ...menu.items,
    {
      id: newId("mi"),
      label: item.label,
      href: item.href,
      order: menu.items.length,
      type: "custom",
    },
  ];
  saveMenus(menus);
}

export function loadMedia(): CmsMedia[] {
  return read<CmsMedia[]>(MEDIA_KEY, []);
}

export function saveMedia(list: CmsMedia[]) {
  write(MEDIA_KEY, list);
}

export function loadTerms(): CmsTerm[] {
  return read<CmsTerm[]>(TERMS_KEY, []);
}

export function saveTerms(list: CmsTerm[]) {
  write(TERMS_KEY, list);
}

export function loadRevisions(parentId?: string): CmsRevision[] {
  const all = read<CmsRevision[]>(REVISIONS_KEY, []);
  if (!parentId) return all;
  return all.filter((r) => r.parentId === parentId);
}

export function applyRevision(revisionId: string) {
  const all = read<CmsRevision[]>(REVISIONS_KEY, []);
  const rev = all.find((r) => r.id === revisionId);
  if (!rev) return null;
  if (rev.parentType === "page") {
    const pages = loadPages();
    const i = pages.findIndex((p) => p.id === rev.parentId);
    if (i < 0) return null;
    pages[i] = {
      ...pages[i],
      title: rev.title,
      blocks: JSON.parse(JSON.stringify(rev.blocks)),
      updatedAt: Date.now(),
    };
    savePages(pages);
    return pages[i];
  }
  const posts = loadPosts();
  const i = posts.findIndex((p) => p.id === rev.parentId);
  if (i < 0) return null;
  posts[i] = {
    ...posts[i],
    title: rev.title,
    blocks: JSON.parse(JSON.stringify(rev.blocks)),
    updatedAt: Date.now(),
  };
  savePosts(posts);
  return posts[i];
}

export function restoreRevision(entityType: "page" | "post", id: string, revisionId: string) {
  void entityType;
  void id;
  return applyRevision(revisionId);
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

export function importBundle(bundle: CmsExportBundle, mode: "merge" | "replace" = "merge") {
  if (mode === "replace") {
    savePages(bundle.pages || []);
    savePosts(bundle.posts || []);
    saveMedia(bundle.media || []);
    saveMenus(bundle.menus || []);
    saveTerms(bundle.terms || []);
    if (bundle.settings) saveSettings({ ...DEFAULT_CMS_SETTINGS, ...bundle.settings });
    return;
  }
  const byId = <T extends { id: string }>(a: T[], b: T[]) => {
    const m = new Map(a.map((x) => [x.id, x]));
    for (const x of b) m.set(x.id, x);
    return [...m.values()];
  };
  savePages(byId(loadPages(), bundle.pages || []));
  savePosts(byId(loadPosts(), bundle.posts || []));
  saveMedia(byId(loadMedia(), bundle.media || []));
  saveMenus(byId(loadMenus(), bundle.menus || []));
  saveTerms(byId(loadTerms(), bundle.terms || []));
  if (bundle.settings) saveSettings({ ...loadSettings(), ...bundle.settings });
}

export function createEmptyPage() {
  return emptyPage();
}

export function ensureSlugUnique(slug: string, excludeId?: string) {
  const s = slugify(slug);
  const taken = new Set(
    [...loadPages(), ...loadPosts()]
      .filter((p) => p.id !== excludeId)
      .map((p) => p.slug)
  );
  if (!taken.has(s)) return s;
  let i = 2;
  while (taken.has(`${s}-${i}`)) i++;
  return `${s}-${i}`;
}
