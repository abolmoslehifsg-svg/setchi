/** بلوک‌های محتوا — شبیه ویرایشگر بلاک وردپرس */
export type CmsBlock =
  | { id: string; type: "heading"; level: 1 | 2 | 3; text: string }
  | { id: string; type: "paragraph"; text: string }
  | { id: string; type: "image"; src: string; alt: string; caption?: string }
  | { id: string; type: "button"; label: string; href: string }
  | { id: string; type: "quote"; text: string; cite?: string }
  | { id: string; type: "divider" }
  | { id: string; type: "html"; html: string };

export type CmsStatus = "draft" | "publish";

export type CmsPage = {
  id: string;
  title: string;
  slug: string;
  status: CmsStatus;
  excerpt?: string;
  blocks: CmsBlock[];
  createdAt: number;
  updatedAt: number;
};

export type CmsPost = CmsPage & {
  tags: string[];
  coverImage?: string;
};

export type CmsMedia = {
  id: string;
  name: string;
  mime: string;
  /** data-URL یا لینک خارجی */
  src: string;
  size: number;
  createdAt: number;
};

export type CmsMenuItem = {
  id: string;
  label: string;
  href: string;
  order: number;
};

export type CmsMenu = {
  id: string;
  name: string;
  location: "header" | "footer" | "custom";
  items: CmsMenuItem[];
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
    title: "صفحه جدید",
    slug: `page-${now.toString(36)}`,
    status: "draft",
    blocks: [
      { id: newId("b"), type: "heading", level: 1, text: "عنوان صفحه" },
      { id: newId("b"), type: "paragraph", text: "متن را اینجا بنویس…" },
    ],
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

export function emptyPost(partial?: Partial<CmsPost>): CmsPost {
  const p = emptyPage(partial) as CmsPost;
  p.id = newId("post");
  p.title = "نوشته جدید";
  p.slug = `post-${Date.now().toString(36)}`;
  p.tags = [];
  return { ...p, ...partial, tags: partial?.tags ?? [] };
}
