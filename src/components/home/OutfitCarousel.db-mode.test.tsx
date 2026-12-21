// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";

const h = vi.hoisted(() => ({ configured: true }));
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => h.configured, getSupabase: () => null }));
vi.mock("@/context/CartContext", () => ({ useCart: () => ({ addItem: () => {} }) }));

import { OutfitCarousel } from "@/components/home/OutfitCarousel";
import { outfits } from "@/data/outfits";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ""; });

async function render() {
  const el = document.createElement("div");
  document.body.appendChild(el);
  await act(async () => { createRoot(el).render(createElement(OutfitCarousel, { outfits: outfits.slice(0, 2) })); });
  return el;
}

describe("OutfitCarousel product links", () => {
  it("database mode: no link to a local sample id (e.g. /products/view/?id=p1) is rendered", async () => {
    h.configured = true;
    const html = (await render()).innerHTML;
    expect(html).not.toMatch(/products\/view\/\?id=/);
    expect(html).toContain("اطلاعات محصول در دسترس نیست");
  });
  it("demo mode (no Supabase): sample products still resolve (prices shown)", async () => {
    h.configured = false;
    const html = (await render()).innerHTML;
    expect(html).not.toContain("قیمت نامشخص");
  });
});
