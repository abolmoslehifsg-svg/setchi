import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(process.cwd(), "src/styles");
const css = (f: string) => readFileSync(join(dir, f), "utf8");

describe("self-hosted fonts", () => {
  for (const file of ["font-vazirmatn.css", "font-fraunces.css"]) {
    it(`${file}: every url() is relative, local, and points at an existing non-empty woff2`, () => {
      const urls = [...css(file).matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((m) => m[1]);
      expect(urls.length).toBeGreaterThan(0);
      for (const u of urls) {
        expect(u, "no hardcoded base path / absolute / external URL").toMatch(/^\.\/fonts\/[\w-]+\.woff2$/);
        const f = join(dir, u);
        expect(existsSync(f), u).toBe(true);
        expect(statSync(f).size).toBeGreaterThan(5000);
        expect(readFileSync(f).subarray(0, 4).toString("latin1"), `${u} is a real WOFF2`).toBe("wOF2");
      }
    });
  }
  it("Vazirmatn Regular (400) and Bold (700) are declared with both Arabic and Latin faces", () => {
    const c = css("font-vazirmatn.css");
    for (const w of [400, 700]) {
      expect(c).toContain(`vazirmatn-arabic-${w}-normal.woff2`);
      expect(c).toContain(`vazirmatn-latin-${w}-normal.woff2`);
    }
  });
  it("no source file hardcodes the old GitHub-Pages font path", () => {
    expect(css("font-vazirmatn.css").replace(/\/\*[\s\S]*?\*\//g, "")).not.toContain("/setchi");
    expect(readFileSync(join(process.cwd(), "src/app/layout.tsx"), "utf8")).not.toMatch(/font-vazirmatn-offline|VazirmatnOffline/);
  });
  it("the licences ship with the fonts", () => {
    expect(existsSync(join(dir, "fonts/OFL-Vazirmatn.txt"))).toBe(true);
    expect(existsSync(join(dir, "fonts/OFL-Fraunces.txt"))).toBe(true);
  });
});
