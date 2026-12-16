import { describe, expect, it } from "vitest";
import { resolveHeroImage } from "./hero-image";

describe("resolveHeroImage", () => {
  it("accepts http(s), root-relative paths and image data URIs", () => {
    expect(resolveHeroImage("https://cdn.example.com/a.jpg")).toBe("https://cdn.example.com/a.jpg");
    expect(resolveHeroImage("  /images/x.webp ")).toBe("/images/x.webp");
    expect(resolveHeroImage("data:image/png;base64,iVBORw0KGgo=")).toMatch(/^data:image\/png/);
  });
  it("returns empty (⇒ bundled image) for empty, whitespace, non-strings and unsafe/invalid values", () => {
    for (const v of ["", "   ", null, undefined, 5, {}, "javascript:alert(1)", "//evil.example/x.png", "data:text/html;base64,AAAA", "data:image/svg+xml;base64,AAAA", "ftp://x/y.png", "not a url", "https://a b.com/x.png"])
      expect(resolveHeroImage(v)).toBe("");
  });
});
