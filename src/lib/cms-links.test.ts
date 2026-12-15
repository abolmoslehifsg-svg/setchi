// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { sanitizeHtml, withBasePath } from "./sanitize";

const hrefOf = (html: string, base: string) => {
  const d = document.createElement("div");
  d.innerHTML = sanitizeHtml(html, base);
  return d.querySelector("a")?.getAttribute("href") ?? null;
};

describe("withBasePath", () => {
  it.each([
    ["/products/", "/setchi", "/setchi/products/"],
    ["/", "/setchi", "/setchi/"],
    ["/setchi/products/", "/setchi", "/setchi/products/"],       // already prefixed
    ["/setchi", "/setchi", "/setchi"],
    ["/setchiX/a", "/setchi", "/setchi/setchiX/a"],               // a different path that merely starts with the same letters
    ["/products/?id=1#x", "/setchi", "/setchi/products/?id=1#x"],
    ["https://example.com/a", "/setchi", "https://example.com/a"],
    ["//example.com/a", "/setchi", "//example.com/a"],
    ["#top", "/setchi", "#top"],
    ["?q=1", "/setchi", "?q=1"],
    ["mailto:a@b.c", "/setchi", "mailto:a@b.c"],
    ["tel:+98912", "/setchi", "tel:+98912"],
    ["about/", "/setchi", "about/"],
    ["/products/", "", "/products/"],                              // no basePath configured
    ["/products/", "/setchi/", "/setchi/products/"],
  ])("%s with base %s -> %s", (href, base, out) => expect(withBasePath(href, base)).toBe(out));
});

describe("CMS HTML links", () => {
  it("internal links keep the basePath, external ones stay external", () => {
    expect(hrefOf('<a href="/products/">x</a>', "/setchi")).toBe("/setchi/products/");
    expect(hrefOf('<a href="https://e.com/x" target="_blank">x</a>', "/setchi")).toBe("https://e.com/x");
    expect(hrefOf('<a href="#sec">x</a>', "/setchi")).toBe("#sec");
    expect(hrefOf('<a href="/products/">x</a>', "")).toBe("/products/");
  });
  it("external target=_blank links still get rel=noopener noreferrer", () => {
    const d = document.createElement("div");
    d.innerHTML = sanitizeHtml('<a href="https://e.com" target="_blank">x</a>', "/setchi");
    expect(d.querySelector("a")!.getAttribute("rel")).toBe("noopener noreferrer");
  });
  it.each([
    '<a href="javascript:alert(1)">x</a>',
    '<a href="  JaVaScRiPt:alert(1)">x</a>',
    '<a href="data:text/html,<script>alert(1)</script>">x</a>',
    '<a href="vbscript:msgbox(1)">x</a>',
  ])("unsafe scheme is stripped, not rewritten: %s", (html) => {
    const out = sanitizeHtml(html, "/setchi");
    expect(out.toLowerCase()).not.toMatch(/javascript:|vbscript:|data:text/);
    expect(hrefOf(html, "/setchi")).toBeNull();
  });
  it("sanitization is unchanged: scripts, handlers, iframes and forms are still removed", () => {
    const out = sanitizeHtml('<a href="/x" onclick="evil()">a</a><script>evil()</script><iframe src="/y"></iframe><form><input></form>', "/setchi");
    expect(out).not.toMatch(/script|onclick|iframe|<form|<input/i);
    expect(out).toContain('href="/setchi/x"');
  });
});
