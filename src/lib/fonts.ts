"use client";

import { emit, readList, writeJson } from "./storage";

export type FontOption = {
  id: string;
  label: string;
  family: string;
  kind: "builtin" | "system" | "custom";
};

export const BUILTIN_FONTS: FontOption[] = [
  {
    id: "vazirmatn",
    label: "وزیرمتن (آفلاین)",
    family: "'Vazirmatn', Tahoma, system-ui, sans-serif",
    kind: "builtin",
  },
  {
    id: "fraunces",
    label: "Fraunces (نمایشی)",
    family: "'Fraunces', Georgia, 'Times New Roman', serif",
    kind: "builtin",
  },
  {
    id: "tahoma",
    label: "تاهوما (سیستم)",
    family: "Tahoma, Arial, sans-serif",
    kind: "system",
  },
  {
    id: "system",
    label: "سیستم پیش‌فرض",
    family: "system-ui, -apple-system, Tahoma, sans-serif",
    kind: "system",
  },
];

export type CustomFont = {
  id: string;
  label: string;
  familyName: string;
  dataUrl: string;
  weight?: number;
};

export const CUSTOM_FONTS_KEY = "setchi_custom_fonts_v1";
export const FONTS_UPDATED_EVENT = "setchi-fonts-updated";

export function loadCustomFonts(): CustomFont[] {
  return readList<CustomFont>(CUSTOM_FONTS_KEY).filter(
    (f) => f && typeof f.id === "string" && typeof f.familyName === "string" && typeof f.dataUrl === "string"
  );
}

/** Returns false when the browser storage is full. */
export function saveCustomFonts(list: CustomFont[]): boolean {
  const ok = writeJson(CUSTOM_FONTS_KEY, list);
  if (ok) emit(FONTS_UPDATED_EVENT);
  return ok;
}

export function addCustomFont(font: CustomFont): boolean {
  const list = [...loadCustomFonts().filter((f) => f.id !== font.id), font];
  const ok = saveCustomFonts(list);
  if (ok) injectCustomFontFaces(list);
  return ok;
}

export function removeCustomFont(id: string) {
  const list = loadCustomFonts().filter((f) => f.id !== id);
  saveCustomFonts(list);
  injectCustomFontFaces(list);
}

export function allFontOptions(): FontOption[] {
  const customs = loadCustomFonts().map((f) => ({
    id: f.id,
    label: `${f.label} (سفارشی)`,
    family: `'${cssSafeName(f.familyName)}', Tahoma, sans-serif`,
    kind: "custom" as const,
  }));
  return [...BUILTIN_FONTS, ...customs];
}

export function resolveFontFamily(id: string | undefined, fallbackId: string): string {
  const list = allFontOptions();
  const found = list.find((f) => f.id === id) || list.find((f) => f.id === fallbackId);
  return found?.family || BUILTIN_FONTS[0].family;
}

const STYLE_ID = "setchi-custom-fonts";

/** Font names/URLs end up inside a <style> block: keep only characters that cannot break out of it. */
const cssSafeName = (name: string) => name.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 60);
const FONT_DATA_URL = /^data:[\w/.+-]*;base64,[A-Za-z0-9+/=]+$/;

export function injectCustomFontFaces(list?: CustomFont[]) {
  if (typeof document === "undefined") return;
  const fonts = list ?? loadCustomFonts();
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = fonts
    .filter((f) => FONT_DATA_URL.test(f.dataUrl))
    .map(
      (f) =>
        `@font-face{font-family:'${cssSafeName(f.familyName)}';font-style:normal;font-weight:${
          Number(f.weight) || 400
        };font-display:swap;src:url("${f.dataUrl}")}`
    )
    .join("\n");
}

export function applyFonts(bodyId: string, displayId: string) {
  if (typeof document === "undefined") return;
  injectCustomFontFaces();
  const root = document.documentElement;
  root.style.setProperty("--font-vazir", resolveFontFamily(bodyId, "vazirmatn"));
  root.style.setProperty("--font-fraunces", resolveFontFamily(displayId, "fraunces"));
  root.style.setProperty("--font-display", resolveFontFamily(displayId, "fraunces"));
}
