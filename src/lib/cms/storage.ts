"use client";

import type { CmsMedia, CmsMenu, CmsPage, CmsPost } from "./types";
import { emptyPage } from "./types";

const PAGES_KEY = "setchi_cms_pages_v1";
const POSTS_KEY = "setchi_cms_posts_v1";
const MENUS_KEY = "setchi_cms_menus_v1";
const MEDIA_KEY = "setchi_cms_media_v1";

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

export function loadPages(): CmsPage[] {
  return read<CmsPage[]>(PAGES_KEY, []);
}

export function savePages(list: CmsPage[]) {
  write(PAGES_KEY, list);
}

export function getPageById(id: string): CmsPage | undefined {
  return loadPages().find((p) => p.id === id);
}

export function getPageBySlug(slug: string): CmsPage | undefined {
  return loadPages().find((p) => p.slug === slug && p.status === "publish");
}

export function upsertPage(page: CmsPage): CmsPage[] {
  const list = loadPages();
  const i = list.findIndex((p) => p.id === page.id);
  const next =
    i >= 0
      ? list.map((p, idx) => (idx === i ? { ...page, updatedAt: Date.now() } : p))
      : [{ ...page, updatedAt: Date.now() }, ...list];
  savePages(next);
  return next;
}

export function removePage(id: string): CmsPage[] {
  const next = loadPages().filter((p) => p.id !== id);
  savePages(next);
  return next;
}

export function loadPosts(): CmsPost[] {
  return read<CmsPost[]>(POSTS_KEY, []);
}

export function savePosts(list: CmsPost[]) {
  write(POSTS_KEY, list);
}

export function getPostBySlug(slug: string): CmsPost | undefined {
  return loadPosts().find((p) => p.slug === slug && p.status === "publish");
}

export function upsertPost(post: CmsPost): CmsPost[] {
  const list = loadPosts();
  const i = list.findIndex((p) => p.id === post.id);
  const next =
    i >= 0
      ? list.map((p, idx) => (idx === i ? { ...post, updatedAt: Date.now() } : p))
      : [{ ...post, updatedAt: Date.now() }, ...list];
  savePosts(next);
  return next;
}

export function removePost(id: string): CmsPost[] {
  const next = loadPosts().filter((p) => p.id !== id);
  savePosts(next);
  return next;
}

export function loadMedia(): CmsMedia[] {
  return read<CmsMedia[]>(MEDIA_KEY, []);
}

export function saveMedia(list: CmsMedia[]) {
  write(MEDIA_KEY, list);
}

export function addMedia(item: CmsMedia): CmsMedia[] {
  const next = [item, ...loadMedia()];
  saveMedia(next);
  return next;
}

export function removeMedia(id: string): CmsMedia[] {
  const next = loadMedia().filter((m) => m.id !== id);
  saveMedia(next);
  return next;
}

const DEFAULT_MENUS: CmsMenu[] = [
  {
    id: "menu_header",
    name: "منوی هدر",
    location: "header",
    items: [
      { id: "mi1", label: "خانه", href: "/", order: 0 },
      { id: "mi2", label: "استایل‌ها", href: "/outfits/", order: 1 },
      { id: "mi3", label: "کمد", href: "/wardrobe/", order: 2 },
      { id: "mi4", label: "محصولات", href: "/products/", order: 3 },
    ],
  },
  {
    id: "menu_footer",
    name: "منوی فوتر",
    location: "footer",
    items: [
      { id: "mf1", label: "درباره", href: "/about/", order: 0 },
      { id: "mf2", label: "تماس", href: "/contact/", order: 1 },
    ],
  },
];

export function loadMenus(): CmsMenu[] {
  const m = read<CmsMenu[] | null>(MENUS_KEY, null);
  if (!m || !m.length) return DEFAULT_MENUS;
  return m;
}

export function saveMenus(list: CmsMenu[]) {
  write(MENUS_KEY, list);
}

export function upsertMenu(menu: CmsMenu): CmsMenu[] {
  const list = loadMenus();
  const i = list.findIndex((x) => x.id === menu.id);
  const next =
    i >= 0 ? list.map((x, idx) => (idx === i ? menu : x)) : [...list, menu];
  saveMenus(next);
  return next;
}

export function getMenuByLocation(loc: CmsMenu["location"]): CmsMenu | undefined {
  return loadMenus().find((m) => m.location === loc);
}

export function ensureSamplePage() {
  if (typeof window === "undefined") return;
  if (loadPages().length) return;
  const sample = emptyPage({
    title: "درباره ستچی (نمونه CMS)",
    slug: "about-cms",
    status: "publish",
    blocks: [
      { id: "b1", type: "heading", level: 1, text: "ستچی از داخل CMS" },
      {
        id: "b2",
        type: "paragraph",
        text: "این صفحه از سیستم مدیریت محتوا ساخته شده — شبیه برگه‌های وردپرس، روی مرورگر ذخیره می‌شود.",
      },
      { id: "b3", type: "button", label: "بازگشت به خانه", href: "/" },
    ],
  });
  upsertPage(sample);
}

export function publicPageHref(slug: string) {
  return `/page-view/?slug=${encodeURIComponent(slug)}`;
}
