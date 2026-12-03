import type { CmsBlock } from "./types";
import { newId } from "./types";

export type PageTemplate = {
  id: string;
  name: string;
  description: string;
  blocks: () => CmsBlock[];
};

function h(level: 1 | 2 | 3, text: string): CmsBlock {
  return { id: newId("b"), type: "heading", level, text };
}
function p(text: string): CmsBlock {
  return { id: newId("b"), type: "paragraph", text };
}
function btn(label: string, href: string): CmsBlock {
  return { id: newId("b"), type: "button", label, href };
}
function div(): CmsBlock {
  return { id: newId("b"), type: "divider" };
}
function list(items: string[], ordered = false): CmsBlock {
  return { id: newId("b"), type: "list", ordered, items };
}
function quote(text: string, cite?: string): CmsBlock {
  return { id: newId("b"), type: "quote", text, cite };
}

export const PAGE_TEMPLATES: PageTemplate[] = [
  {
    id: "blank",
    name: "خالی",
    description: "بدون بلوک",
    blocks: () => [],
  },
  {
    id: "about",
    name: "درباره ما",
    description: "معرفی برند + دکمه تماس",
    blocks: () => [
      h(1, "درباره ستچی"),
      p(
        "ستچی دستیار پیدا کردن استایل مردانه است. سلیقه‌ات را می‌شناسیم و با لباس‌های موجودت ترکیب می‌سازیم."
      ),
      div(),
      h(2, "چه کار می‌کنیم؟"),
      list([
        "پیشنهاد استایل بر اساس فرم بدن و سلیقه",
        "کمد شخصی برای لباس‌های خودت",
        "ترکیب‌های آماده قابل خرید",
      ]),
      btn("شروع کن", "/style-assistant/"),
    ],
  },
  {
    id: "contact",
    name: "تماس",
    description: "صفحه ارتباط",
    blocks: () => [
      h(1, "تماس با ما"),
      p("برای پشتیبانی، همکاری برند یا پیشنهاد، از راه‌های زیر پیام بده."),
      list(["تلگرام: از تنظیمات سایت", "ایمیل: support@setchi.local"], false),
      quote("پاسخ معمولاً کمتر از ۲۴ ساعت.", "پشتیبانی ستچی"),
      btn("بازگشت به خانه", "/"),
    ],
  },
  {
    id: "landing",
    name: "لندینگ ساده",
    description: "عنوان بزرگ + دو دکمه",
    blocks: () => [
      h(1, "استایلت رو پیدا کن"),
      p("در کمتر از یک دقیقه سه استایل مناسب خودت بگیر."),
      btn("دستیار استایل", "/style-assistant/"),
      btn("گالری استایل‌ها", "/outfits/"),
      div(),
      h(2, "چرا ستچی؟"),
      list([
        "شخصی‌سازی واقعی",
        "کمد لباس خودت",
        "ترکیب‌های روزمره مردانه",
      ]),
    ],
  },
  {
    id: "guide",
    name: "راهنما / آموزش",
    description: "مقاله راهنما با فهرست",
    blocks: () => [
      h(1, "عنوان راهنما"),
      p("در این راهنما قدم‌به‌قدم یاد می‌گیری…"),
      h(2, "مراحل"),
      list(["گام اول", "گام دوم", "گام سوم"], true),
      h(2, "نکته"),
      quote("نکته مهم را اینجا بنویس."),
      p("جمع‌بندی کوتاه در پایان."),
    ],
  },
];

export function applyTemplate(id: string): CmsBlock[] {
  const t = PAGE_TEMPLATES.find((x) => x.id === id);
  return t ? t.blocks() : [];
}
