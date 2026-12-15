// Serves the static export the way GitHub Pages does (under /<basePath>/) and checks that nested routes, refreshes,
// assets and the 404 page work. Run after `npm run build`:  node scripts/verify-export.mjs [outDir] [basePath]
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const out = process.argv[2] ?? "out";
const base = (process.argv[3] ?? process.env.NEXT_PUBLIC_BASE_PATH ?? "/setchi").replace(/\/$/, "");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".txt": "text/plain", ".json": "application/json" };

function resolveFile(urlPath) {
  if (!urlPath.startsWith(base + "/") && urlPath !== base) return null; // GitHub Pages only serves the repo path
  const rel = normalize(decodeURIComponent(urlPath.slice(base.length))).replace(/^(\.\.[/\\])+/, "");
  let file = join(out, rel);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  return existsSync(file) && statSync(file).isFile() ? file : null;
}

const server = createServer((req, res) => {
  const file = resolveFile(new URL(req.url, "http://x").pathname);
  if (!file) {
    const nf = join(out, "404.html");
    res.writeHead(404, { "content-type": "text/html" });
    res.end(existsSync(nf) ? readFileSync(nf) : "not found");
    return;
  }
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});

const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); };
async function get(path) {
  const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`);
  return { status: r.status, text: await r.text() };
}

server.listen(0, async () => {
  try {
    const routes = ["/", "/cart/", "/products/", "/products/view/", "/outfits/view/", "/style-assistant/", "/try-on/", "/admin/", "/seller/dashboard/"];
    const assets = new Set();
    for (const r of routes) {
      const { status, text } = await get(`${base}${r}`);
      check(status === 200, `${base}${r} -> ${status} (expected 200)`);
      check(!/(?:src|href)="\/_next\//.test(text), `${r}: root-absolute /_next reference (ignores basePath)`);
      check(!/(?:src|href)="\/(?!\/|setchi)[a-z]/i.test(text.replace(new RegExp(`${base}/`, "g"), "")), `${r}: root-absolute link outside ${base}`);
      for (const m of text.matchAll(new RegExp(`(?:src|href)="(${base}/_next/[^"]+)"`, "g"))) assets.add(m[1]);
    }
    check(assets.size > 0, `no ${base}/_next assets referenced`);
    for (const a of [...assets].slice(0, 40)) {
      const { status } = await get(a);
      check(status === 200, `asset ${a} -> ${status}`);
    }
    const nf = await get(`${base}/definitely-not-a-page/`);
    check(nf.status === 404, `unknown route should be 404, got ${nf.status}`);
    const root = await get("/");
    check(root.status === 404, "outside the base path nothing is served (as on GitHub Pages)");
  } catch (e) {
    failures.push(`exception: ${e.message}`);
  }
  server.close();
  if (failures.length) {
    console.error("verify-export FAILED:\n - " + failures.join("\n - "));
    process.exit(1);
  }
  console.log(`verify-export OK: routes + assets served under ${base}/`);
});
