// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import SafeImage, { IMAGE_PLACEHOLDER, isUsableImageSrc } from "@/components/SafeImage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ""; });

async function mount(src: string) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  await act(async () => { createRoot(el).render(createElement(SafeImage, { src, alt: "x", width: 40, height: 50 })); });
  return el.querySelector("img")!;
}

describe("isUsableImageSrc", () => {
  it("accepts https, site paths and data images", () => {
    for (const s of ["https://a.b/c.jpg", "/home/x.jpg", "data:image/svg+xml;utf8,<svg/>"]) expect(isUsableImageSrc(s), s).toBe(true);
  });
  it("rejects empty, whitespace, javascript:, http: and bare strings", () => {
    for (const s of ["", "  ", "javascript:alert(1)", "http://insecure/x.jpg", "x.jpg", "https://a b/c.jpg", "ftp://x"]) expect(isUsableImageSrc(s), s).toBe(false);
    expect(isUsableImageSrc(undefined)).toBe(false);
  });
});

describe("SafeImage", () => {
  it("renders a valid source as given", async () => {
    expect((await mount("https://example.com/a.jpg")).getAttribute("src")).toContain("example.com");
  });
  it("uses the branded placeholder for an invalid reference without waiting for a network error", async () => {
    expect((await mount("javascript:alert(1)")).getAttribute("src")).toBe(IMAGE_PLACEHOLDER);
  });
  it("switches to the branded placeholder when loading fails", async () => {
    const img = await mount("https://example.com/missing.jpg");
    await act(async () => { img.dispatchEvent(new Event("error")); });
    expect(document.querySelector("img")!.getAttribute("src")).toBe(IMAGE_PLACEHOLDER);
  });
  it("placeholder is branded and keeps the 4:5 ratio", () => {
    const svg = decodeURIComponent(IMAGE_PLACEHOLDER);
    expect(svg).toContain("SETCHI");
    expect(svg).toContain('viewBox="0 0 400 500"');
  });
});
