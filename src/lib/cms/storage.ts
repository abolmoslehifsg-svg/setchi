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
import { emit, readJson, writeJson } from "../storage";
import { DEFAULT_CMS_SETTINGS, emptyPage, newId } from "./types";

const PAGES_KEY = "setchi_cms_pages_v2";
const POSTS_KEY = "setchi_cms_posts_v2";
const MENUS_KEY = "setchi_cms_menus_v2";
const MEDIA_KEY = "setchi_cms_media_v2";
const TERMS_KEY = "setchi_cms_terms_v2";
const SETTINGS_KEY = "setchi_cms_settings_v2";
const REVISIONS_KEY = "setchi_cms_revisions_v1";

export const CMS_UPDATED = "setchi-cms-updated";

/** Every localStorage key the CMS owns (used by backups). */
export const CMS_STORAGE_KEYS = [
  PAGES_KEY,
  POSTS_KEY,
  MENUS_KEY,
  MEDIA_KEY,
  TERMS_KEY,
  SETTINGS_KEY,
  REVISIONS_KEY,
];

export class CmsStorageError extends Error {
  constructor() {
    super("فضای مرورگر پر است؛ تصاویر را کم‌حجم‌تر کنید یا موارد قدیمی را حذف کنید.");
  }
}

function read<T>(key: string, fallback: T): T {
  const value = readJson<unknown>(key, fallback);
  // stored collections must stay arrays; stored objects (settings) must stay objects
  return Array.isArray(fallback) === Array.isArray(value) && value != null ? (value as T) : fallback;
}

function write<T>(key: string, value: T) {
  if (!writeJson(key, value)) throw new CmsStorageError();
  emit(CMS_UPDATED);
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
    blocks: structuredClone(doc.blocks),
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

export function removePage(id: string) {
  savePages(loadPages().filter((p) => p.id !== id));
}

export function trashPage(id: string) {
  const list = loadPages();
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return;
  list[i] = { ...list[i], status: "trash", updatedAt: Date.now() };
  savePages(list);
}

export function restorePage(id: string, status: "draft" | "publish" = "draft") {
  const list = loadPages();
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return;
  list[i] = { ...list[i], status, updatedAt: Date.now() };
  savePages(list);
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
  const i = list.findIndex((x) => x.id === post.id);
  const next = {
    ...(normalizePage(post) as CmsPost),
    tags: post.tags || [],
    categoryIds: post.categoryIds || [],
    sticky: !!post.sticky,
    commentStatus: post.commentStatus || "open",
    updatedAt: Date.now(),
  };
  if (opts?.revision !== false) pushRevision("post", next);
  if (i >= 0) list[i] = next;
  else list.push(next);
  savePosts(list);
  return list;
}

export function removePost(id: string) {
  savePosts(loadPosts().filter((p) => p.id !== id));
}

export function trashPost(id: string) {
  const list = loadPosts();
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return;
  list[i] = { ...list[i], status: "trash", updatedAt: Date.now() };
  savePosts(list);
}

export function restorePost(id: string, status: "draft" | "publish" = "draft") {
  const list = loadPosts();
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return;
  list[i] = { ...list[i], status, updatedAt: Date.now() };
  savePosts(list);
}

export function addPageToMenu(
  location: "header" | "footer",
  item: { label: string; href: string }
) {
  const menus = loadMenus();
  const existing = menus.find((m) => m.location === location);
  const menu: CmsMenu = existing ?? {
    id: newId("menu"),
    name: location === "header" ? "هدر" : "فوتر",
    location,
    items: [],
  };
  menu.items = [
    ...menu.items,
    { id: newId("mi"), label: item.label, href: item.href, order: menu.items.length, type: "custom" },
  ];
  saveMenus(existing ? menus.map((m) => (m.id === menu.id ? menu : m)) : [...menus, menu]);
}

export function loadTerms(): CmsTerm[] {
  return read<CmsTerm[]>(TERMS_KEY, []);
}

export function saveTerms(list: CmsTerm[]) {
  write(TERMS_KEY, list);
}

export function upsertTerm(term: CmsTerm) {
  const list = loadTerms();
  const i = list.findIndex((t) => t.id === term.id);
  if (i >= 0) list[i] = term;
  else list.push(term);
  saveTerms(list);
}

export function removeTerm(id: string) {
  saveTerms(loadTerms().filter((t) => t.id !== id));
}

export function loadMedia(): CmsMedia[] {
  return read<CmsMedia[]>(MEDIA_KEY, []);
}

export function saveMedia(list: CmsMedia[]) {
  write(MEDIA_KEY, list);
}

export function addMedia(item: CmsMedia) {
  saveMedia([item, ...loadMedia()]);
}

export function removeMedia(id: string) {
  saveMedia(loadMedia().filter((m) => m.id !== id));
}

export function loadMenus(): CmsMenu[] {
  return read<CmsMenu[]>(MENUS_KEY, []);
}

export function saveMenus(list: CmsMenu[]) {
  write(MENUS_KEY, list);
}

export function upsertMenu(menu: CmsMenu) {
  const list = loadMenus();
  const i = list.findIndex((m) => m.id === menu.id);
  if (i >= 0) list[i] = menu;
  else list.push(menu);
  saveMenus(list);
}

export function getMenuByLocation(loc: CmsMenu["location"]) {
  return loadMenus().find((m) => m.location === loc);
}

export function loadRevisions(parentId?: string): CmsRevision[] {
  const all = read<CmsRevision[]>(REVISIONS_KEY, []);
  return parentId ? all.filter((r) => r.parentId === parentId) : all;
}

export function applyRevision(revisionId: string): { ok: boolean; error?: string } {
  const all = read<CmsRevision[]>(REVISIONS_KEY, []);
  const rev = all.find((r) => r.id === revisionId);
  if (!rev) return { ok: false, error: "not found" };
  if (rev.parentType === "page") {
    const pages = loadPages();
    const i = pages.findIndex((p) => p.id === rev.parentId);
    if (i < 0) return { ok: false, error: "page missing" };
    pages[i] = {
      ...pages[i],
      title: rev.title,
      blocks: structuredClone(rev.blocks),
      updatedAt: Date.now(),
    };
    savePages(pages);
    return { ok: true };
  }
  const posts = loadPosts();
  const i = posts.findIndex((p) => p.id === rev.parentId);
  if (i < 0) return { ok: false, error: "post missing" };
  posts[i] = {
    ...posts[i],
    title: rev.title,
    blocks: structuredClone(rev.blocks),
    updatedAt: Date.now(),
  };
  savePosts(posts);
  return { ok: true };
}

export function bulkRestorePages(ids: string[], status: "draft" | "publish" = "draft") {
  const set = new Set(ids);
  savePages(
    loadPages().map((p) =>
      set.has(p.id) && p.status === "trash" ? { ...p, status, updatedAt: Date.now() } : p
    )
  );
}

export function bulkRestorePosts(ids: string[], status: "draft" | "publish" = "draft") {
  const set = new Set(ids);
  savePosts(
    loadPosts().map((p) =>
      set.has(p.id) && p.status === "trash" ? { ...p, status, updatedAt: Date.now() } : p
    )
  );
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

export function ensureSamplePage() {
  const pages = loadPages();
  if (pages.some((p) => p.slug === "sample")) return;
  const sample = emptyPage({
    title: "برگه نمونه",
    slug: "sample",
    status: "draft",
  });
  upsertPage(sample, { revision: false });
}

export function publicPageHref(slug: string) {
  return `/page-view/?slug=${encodeURIComponent(slug)}`;
}

export function countByStatus<T extends { status: string }>(list: T[]) {
  const counts = { all: list.length, publish: 0, draft: 0, private: 0, trash: 0 };
  for (const item of list) {
    if (item.status in counts) (counts as Record<string, number>)[item.status]++;
  }
  return counts;
}
