// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/assets/about-store.svg", () => ({ default: { src: "/_next/static/media/about-store.abc.svg", width: 800, height: 1000 } }));
import { AboutImage } from "./AboutImage";

let root: Root; let el: HTMLElement;
const render = async (src: unknown) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => { root.render(createElement(AboutImage, { src, alt: "ستچی" })); }); };
const img = () => el.querySelector("img") as HTMLImageElement;
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("About image fallback", () => {
  it("empty, whitespace, non-string and unsafe values show the bundled local image with the alt text", async () => {
    for (const v of ["", "  ", undefined, 7, "javascript:alert(1)"]) {
      await render(v);
      expect(img().getAttribute("src")).toContain("/_next/static/media/about-store");
      expect(img().getAttribute("alt")).toBe("ستچی");
      act(() => root.unmount()); el.remove();
    }
  });
  it("a valid URL is used, and replaced by the local image when it fails to load", async () => {
    await render("https://cdn.example.com/a.jpg");
    expect(img().getAttribute("src")).toContain("cdn.example.com");
    await act(async () => { img().dispatchEvent(new Event("error")); });
    expect(img().getAttribute("src")).toContain("about-store");
  });
});
