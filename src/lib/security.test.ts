// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { sanitizeHtml } from "./sanitize";
import { isInternalHref, safeHref, safeMediaSrc } from "./safe-url";
import { hashPassword, verifyPassword } from "./auth/password";

describe("sanitizeHtml (XSS payloads)", () => {
  const dangerous: [string, RegExp][] = [
    ['<script>alert(1)</script>', /<script/i],
    ['<img src=x onerror="alert(1)">', /onerror/i],
    ['<a href="javascript:alert(1)">x</a>', /javascript:/i],
    ['<a href=" jav&#x09;ascript:alert(1)">x</a>', /javascript:/i],
    ['<svg onload="alert(1)"><circle/></svg>', /onload/i],
    ['<iframe src="https://evil.example"></iframe>', /<iframe/i],
    ['<form action="https://evil.example"><input name=p></form>', /<form|<input/i],
    ['<object data="x"></object><embed src="x">', /<object|<embed/i],
    ['<style>body{background:url(javascript:alert(1))}</style>', /<style/i],
    ['<div onclick="alert(1)">x</div>', /onclick/i],
    ['<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>', /onerror/i],
    ['<button onclick="x()">b</button>', /<button/i],
  ];
  it.each(dangerous)("strips %s", (payload, forbidden) => {
    expect(sanitizeHtml(payload)).not.toMatch(forbidden);
  });
  it("keeps harmless formatting and safe links, and adds rel to target=_blank", () => {
    const out = sanitizeHtml('<p>سلام <b>دنیا</b> <a href="https://example.com" target="_blank">link</a></p>');
    expect(out).toContain("<b>دنیا</b>");
    expect(out).toContain('href="https://example.com"');
    expect(out).toContain('rel="noopener noreferrer"');
  });
});

describe("safeHref / safeMediaSrc", () => {
  it.each([
    "javascript:alert(1)", " JaVaScRiPt:alert(1)", "java\nscript:alert(1)", "java\tscript:alert(1)", "\u0001javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>", "vbscript:msgbox(1)", "file:///etc/passwd", "//evil.example", "/\\evil.example", "\\\\evil.example",
  ])("safeHref neutralises %j", (u) => expect(safeHref(u)).toBe("#"));
  it.each(["/products/", "#top", "https://example.com/a?b=1", "http://example.com", "mailto:a@b.co", "tel:+989123456780", "relative/path"])(
    "safeHref keeps %s", (u) => expect(safeHref(u)).toBe(u));
  it.each([
    "javascript:alert(1)", "data:text/html;base64,PHNjcmlwdD4=", "data:image/svg+xml;base64,PHN2Zz4=", "//evil.example/x.png", "ftp://x/y.png", "blob:https://x/1",
  ])("safeMediaSrc rejects %j", (u) => expect(safeMediaSrc(u)).toBe(""));
  it.each(["https://images.unsplash.com/a.jpg", "/img/a.png", "data:image/png;base64,AAAA", "data:video/mp4;base64,AAAA"])(
    "safeMediaSrc keeps %s", (u) => expect(safeMediaSrc(u)).toBe(u));
  it("isInternalHref excludes protocol-relative forms", () => {
    expect(isInternalHref("/a")).toBe(true);
    expect(isInternalHref("//evil")).toBe(false);
    expect(isInternalHref("/\\evil")).toBe(false);
  });
});

describe("legacy plaintext passwords", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("are accepted by default (so they can be upgraded on login) and refused once the switch is off", async () => {
    expect(await verifyPassword("old", "old")).toBe(true);
    vi.stubEnv("NEXT_PUBLIC_ALLOW_LEGACY_PLAINTEXT", "false");
    expect(await verifyPassword("old", "old")).toBe(false);
    expect(await verifyPassword("new", await hashPassword("new"))).toBe(true); // hashed accounts unaffected
  });
});
