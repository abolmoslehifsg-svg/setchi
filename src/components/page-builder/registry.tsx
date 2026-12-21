import type { ComponentType } from "react";
import { SECTION_DEFS } from "@/lib/page-builder/registry-defs";
import { CategoryGrid, CtaBanner, Hero, ImageText, RichText, Steps } from "./sections";

/** type -> React component. Must have exactly the same keys as SECTION_DEFS (enforced by a test). */
export const SECTION_COMPONENTS: Record<string, ComponentType<{ props: Record<string, unknown> }>> = {
  hero: Hero,
  "rich-text": RichText,
  "image-text": ImageText,
  steps: Steps,
  "category-grid": CategoryGrid,
  "cta-banner": CtaBanner,
};
export const REGISTERED_TYPES = Object.keys(SECTION_DEFS);
