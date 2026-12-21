import type { FieldDef, SectionDef } from "./types";

/** Controlled design options instead of free CSS: every value maps to existing design tokens (see sections/shared.tsx). */
export const BACKGROUNDS = [
  { value: "none", label: "بدون پس‌زمینه" },
  { value: "muted", label: "خاکستری ملایم" },
  { value: "card", label: "کارت" },
  { value: "primary", label: "رنگ اصلی برند" },
] as const;
export const ALIGNS = [{ value: "start", label: "راست" }, { value: "center", label: "وسط" }];
export const VISIBILITY = [
  { value: "all", label: "همه دستگاه‌ها" },
  { value: "desktop", label: "فقط دسکتاپ" },
  { value: "mobile", label: "فقط موبایل" },
];

const common: FieldDef[] = [
  { key: "background", label: "پس‌زمینه", kind: "select", options: [...BACKGROUNDS] },
  { key: "visibility", label: "نمایش در", kind: "select", options: VISIBILITY },
];
const commonDefaults = { background: "none", visibility: "all" };

export const SECTION_DEFS: Record<string, SectionDef> = {
  hero: {
    type: "hero", label: "هیرو", description: "بخش بالای صفحه با عنوان، متن، تصویر و دکمه.",
    fields: [
      { key: "title", label: "عنوان", kind: "text", max: 120, required: true },
      { key: "subtitle", label: "زیرعنوان", kind: "textarea", max: 400 },
      { key: "image", label: "تصویر", kind: "image" },
      { key: "ctaLabel", label: "متن دکمه", kind: "text", max: 40 },
      { key: "ctaHref", label: "مقصد دکمه", kind: "url" },
      { key: "variant", label: "چیدمان", kind: "select", options: [{ value: "split", label: "دو ستونه" }, { value: "centered", label: "وسط‌چین" }] },
      { key: "align", label: "تراز متن", kind: "select", options: ALIGNS },
      ...common,
    ],
    defaults: { title: "عنوان صفحه", subtitle: "", image: "", ctaLabel: "", ctaHref: "", variant: "split", align: "start", ...commonDefaults },
  },
  "rich-text": {
    type: "rich-text", label: "متن", description: "عنوان و چند پاراگراف متن ساده (بدون HTML).",
    fields: [
      { key: "title", label: "عنوان", kind: "text", max: 120 },
      { key: "body", label: "متن", kind: "textarea", max: 4000 },
      { key: "align", label: "تراز متن", kind: "select", options: ALIGNS },
      ...common,
    ],
    defaults: { title: "", body: "", align: "start", ...commonDefaults },
  },
  "image-text": {
    type: "image-text", label: "تصویر و متن", description: "تصویر کنار عنوان، متن و دکمه.",
    fields: [
      { key: "eyebrow", label: "برچسب کوچک", kind: "text", max: 40 },
      { key: "title", label: "عنوان", kind: "text", max: 120, required: true },
      { key: "body", label: "متن", kind: "textarea", max: 1500 },
      { key: "image", label: "تصویر", kind: "image" },
      { key: "ctaLabel", label: "متن دکمه", kind: "text", max: 40 },
      { key: "ctaHref", label: "مقصد دکمه", kind: "url" },
      { key: "imageSide", label: "جایگاه تصویر", kind: "select", options: [{ value: "start", label: "راست" }, { value: "end", label: "چپ" }] },
      ...common,
    ],
    defaults: { eyebrow: "", title: "عنوان", body: "", image: "", ctaLabel: "", ctaHref: "", imageSide: "start", ...commonDefaults },
  },
  steps: {
    type: "steps", label: "مراحل", description: "چند مرحلهٔ شماره‌دار.",
    fields: [
      { key: "title", label: "عنوان", kind: "text", max: 120 },
      { key: "subtitle", label: "زیرعنوان", kind: "textarea", max: 300 },
      {
        key: "items", label: "مراحل", kind: "list", maxItems: 8,
        itemFields: [{ key: "title", label: "عنوان", kind: "text", max: 80, required: true }, { key: "desc", label: "توضیح", kind: "textarea", max: 300 }],
      },
      ...common,
    ],
    defaults: { title: "", subtitle: "", items: [], ...commonDefaults },
  },
  "category-grid": {
    type: "category-grid", label: "شبکه دسته‌ها", description: "کارت‌های تصویری با لینک.",
    fields: [
      { key: "title", label: "عنوان", kind: "text", max: 120 },
      { key: "subtitle", label: "زیرعنوان", kind: "textarea", max: 300 },
      {
        key: "items", label: "کارت‌ها", kind: "list", maxItems: 12,
        itemFields: [
          { key: "title", label: "عنوان", kind: "text", max: 60, required: true },
          { key: "desc", label: "توضیح", kind: "text", max: 120 },
          { key: "image", label: "تصویر", kind: "image" },
          { key: "href", label: "مقصد", kind: "url" },
        ],
      },
      { key: "columns", label: "تعداد ستون (دسکتاپ)", kind: "number", min: 2, max: 4 },
      ...common,
    ],
    defaults: { title: "", subtitle: "", items: [], columns: 4, ...commonDefaults },
  },
  "cta-banner": {
    type: "cta-banner", label: "بنر فراخوان", description: "نوار تبلیغاتی با عنوان و دکمه.",
    fields: [
      { key: "title", label: "عنوان", kind: "text", max: 120, required: true },
      { key: "body", label: "متن", kind: "textarea", max: 300 },
      { key: "ctaLabel", label: "متن دکمه", kind: "text", max: 40 },
      { key: "ctaHref", label: "مقصد دکمه", kind: "url" },
      { key: "align", label: "تراز متن", kind: "select", options: ALIGNS },
      ...common,
    ],
    defaults: { title: "عنوان بنر", body: "", ctaLabel: "", ctaHref: "", align: "center", ...commonDefaults, background: "primary" },
  },
};

export const SECTION_TYPES = Object.keys(SECTION_DEFS);
export const isKnownSectionType = (t: unknown): t is string => typeof t === "string" && Object.prototype.hasOwnProperty.call(SECTION_DEFS, t);
