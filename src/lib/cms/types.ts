/** بلوک‌های محتوا — شبیه Gutenberg */
export type CmsBlock =
  | { id: string; type: "heading"; level: 1 | 2 | 3; text: string }
  | { id: string; type: "paragraph"; text: string }
  | { id: string; type: "image"; src: string; alt: string; caption?: string }
  | { id: string; type: "button"; label: string; href: string }
  | { id: string; type: "quote"; text: string; cite?: string }
  | { id: string; type: "divider" }
  | { id: string; type: "list"; ordered?: boolean; items: string[] }
  | { id: string; type: "html"; html: string }
  | { id: string; type: "gallery"; images: { src: string; alt?: string }[]; columns?: 2 | 3 | 4 }
  | { id: string; type: "video"; src: string; poster?: string; caption?: string };

export type CmsStatus = "draft" | "publish" | "private" | "trash";

export type CmsPage = {
  id: string;
  title: string;
  slug: string;
  status: CmsStatus;
  parentId?: string | null;
  menuOrder: number;
  excerpt?: string;
  featuredImage?: string;
  template: "default" | "full-width" | "narrow";
  seoTitle?: string;
  seoDescription?: string;
  blocks: CmsBlock[];
  author?: string;
  createdAt: number;
  updatedAt: number;
};

export type CmsPost = CmsPage & {
  tags: string[];
  categoryIds: string[];
  sticky?: boolean;
  commentStatus: "open" | "closed";
};

export type CmsTerm = {
  id: string;
  name: string;
  slug: string;
  taxonomy: "category" | "post_tag";
  description?: string;
  parentId?: string | null;
  count: number;
};

export type CmsMedia = {
  id: string;
  name: string;
  mime: string;
  src: string;
  size: number;
  alt?: string;
  caption?: string;
  width?: number;
  height?: number;
  createdAt: number;
};

export type CmsMenuItem = {
  id: string;
  label: string;
  href: string;
  order: number;
  parentId?: string | null;
  type: "custom" | "page" | "post" | "category";
  objectId?: string;
};

export type CmsMenu = {
  id: string;
  name: string;
  location: "header" | "footer" | "custom";
  items: CmsMenuItem[];
};

export type CmsSettings = {
  siteTitle: string;
  tagline: string;
  siteLanguage: "fa" | "en";
  postsPerPage: number;
  defaultPostStatus: CmsStatus;
  dateFormat: "fa-IR";
  showOnFront: "posts" | "page";
  pageOnFront?: string;
  pageForPosts?: string;
  allowComments: boolean;
  timezoneLabel: string;
};

export type CmsRevision = {
  id: string;
  parentId: string;
  parentType: "page" | "post";
  title: string;
  blocks: CmsBlock[];
  createdAt: number;
  author?: string;
};

export type CmsExportBundle = {
  version: 1;
  exportedAt: number;
  pages: CmsPage[];
  posts: CmsPost[];
  media: CmsMedia[];
  menus: CmsMenu[];
  terms: CmsTerm[];
  settings: CmsSettings;
};

export function newId(prefix = "c") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function slugify(input: string): string {
  return (
    input
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, "-")
      .replace(/[^\u0600-\u06FFa-z0-9-]/gi, "")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || `item-${Date.now().toString(36)}`
  );
}

export function emptyPage(partial?: Partial<CmsPage>): CmsPage {
  const now = Date.now();
  return {
    id: newId("page"),
    title: "برگه جدید",
    slug: `page-${now.toString(36)}`,
    status: "draft",
    parentId: null,
    menuOrder: 0,
    template: "default",
    blocks: [
      { id: newId("b"), type: "heading", level: 1, text: "عنوان برگه" },
      { id: newId("b"), type: "paragraph", text: "محتوا را اینجا بنویس…" },
    ],
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

export function emptyPost(partial?: Partial<CmsPost>): CmsPost {
  const base = emptyPage({
    title: "نوشته جدید",
    slug: `post-${Date.now().toString(36)}`,
    ...partial,
  });
  return {
    ...base,
    id: newId("post"),
    tags: partial?.tags ?? [],
    categoryIds: partial?.categoryIds ?? [],
    sticky: partial?.sticky ?? false,
    commentStatus: partial?.commentStatus ?? "open",
  };
}

export const DEFAULT_CMS_SETTINGS: CmsSettings = {
  siteTitle: "SETCHI",
  tagline: "استایلت رو پیدا کن",
  siteLanguage: "fa",
  postsPerPage: 10,
  defaultPostStatus: "draft",
  dateFormat: "fa-IR",
  showOnFront: "posts",
  allowComments: true,
  timezoneLabel: "Asia/Tehran",
};
