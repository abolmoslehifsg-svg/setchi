// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown }) => createElement("a", { href: p.href }, p.children as never) }));
vi.mock("@/lib/customer-auth", () => ({ useCustomerSession: () => ({ user: null }) }));
vi.mock("@/assets/hero-outfit.svg", () => ({ default: { src: "/_next/static/media/hero-outfit.abc.svg", width: 800, height: 1000 } }));

import { HomeHero } from "./HomeHero";
import { SITE_CONTENT_KEY } from "@/lib/site-content";

let root: Root; let el: HTMLElement;
const render = async () => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => { root.render(createElement(HomeHero)); }); };
const heroImg = () => el.querySelector("img") as HTMLImageElement;
const store = (heroImage: unknown) => localStorage.setItem(SITE_CONTENT_KEY, JSON.stringify({ heroImage }));
beforeEach(() => localStorage.clear());
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("HomeHero image", () => {
  it("default content: the bundled local image (no external host, never empty)", async () => {
    await render();
    expect(heroImg().getAttribute("src")).toContain("/_next/static/media/hero-outfit");
    expect(heroImg().getAttribute("alt")).toBeTruthy();
  });
  it("an empty / whitespace / invalid configured image falls back to the bundled one", async () => {
    for (const v of ["", "   ", "javascript:alert(1)", 42]) {
      localStorage.clear(); store(v);
      await render();
      expect(heroImg().getAttribute("src")).toContain("hero-outfit");
      act(() => root.unmount()); el.remove();
    }
  });
  it("a valid configured image is used, and replaced by the bundled one if it fails to load", async () => {
    store("https://cdn.example.com/hero.jpg");
    await render();
    expect(heroImg().getAttribute("src")).toContain("cdn.example.com");
    await act(async () => { heroImg().dispatchEvent(new Event("error")); });
    expect(heroImg().getAttribute("src")).toContain("hero-outfit");
  });
});
