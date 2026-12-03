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
  | {
      id: string;
      type: "gallery";
      images: { src: string; alt?: string }[];
      columns?: 2 | 3 | 4;
    };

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
  count: number;
  parentId: string | null;
};

export type CmsMedia = {
  id: string;
  url: string;
  name: string;
  mime?: string;
  size?: number;
  createdAt: number;
};

export type CmsMenuItem = {
  id: string;
  label: string;
  href: string;
  order: number;
  type: "custom" | "page" | "post";
};

export type CmsMenu = {
  id: string;
  name: string;
  location: "header" | "footer";
  items: CmsMenuItem[];
};

export type CmsSettings = {
  siteTitle: string;
  tagline: string;
  postsPerPage: number;
  timezoneLabel: string;
};

export const DEFAULT_CMS_SETTINGS: CmsSettings = {
  siteTitle: "ستچی",
  tagline: "استایلت رو پیدا کن",
  postsPerPage: 10,
  timezoneLabel: "Asia/Tehran",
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
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function slugify(input: string): string {
  const map: Record<string, string> = {
    آ: "a",
    ا: "a",
    ب: "b",
    پ: "p",
    ت: "t",
    ث: "s",
    ج: "j",
    چ: "ch",
    ح: "h",
    خ: "kh",
    د: "d",
    ذ: "z",
    ر: "r",
    ز: "z",
    ژ: "zh",
    س: "s",
    ش: "sh",
    ص: "s",
    ض: "z",
    ط: "t",
    ظ: "z",
    ع: "a",
    غ: "gh",
    ف: "f",
    ق: "gh",
    ک: "k",
    گ: "g",
    ل: "l",
    م: "m",
    ن: "n",
    و: "v",
    ه: "h",
    ی: "y",
    ء: "",
    ئ: "y",
    ؤ: "v",
    ة: "h",
  };
  let s = (input || "").trim().toLowerCase();
  s = s
    .split("")
    .map((ch) => map[ch] ?? ch)
    .join("");
  s = s
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return s || `item-${Date.now().toString(36)}`;
}

export function emptyPage(partial?: Partial<CmsPage>): CmsPage {
  const now = Date.now();
  return {
    id: newId("page"),
    title: "",
    slug: "",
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
    title: partial?.title,
    slug: partial?.slug,
    status: partial?.status,
  });
  return {
    ...base,
    id: newId("post"),
    tags: [],
    categoryIds: [],
    sticky: false,
    commentStatus: "open",
    blocks: [
      { id: newId("b"), type: "heading", level: 1, text: partial?.title || "عنوان نوشته" },
      { id: newId("b"), type: "paragraph", text: "" },
    ],
    ...partial,
  };
}
