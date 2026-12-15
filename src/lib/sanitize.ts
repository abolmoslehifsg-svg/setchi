import DOMPurify from "dompurify";

const ENV_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "/setchi";

/**
 * Raw HTML links are not rewritten by next/link, so root-relative CMS links ("/products/") would
 * leave the app when it is served under a basePath. Only root-relative paths are touched:
 * external URLs, protocol-relative "//host", "#anchors", "?query", mailto:/tel: and relative paths stay as they are.
 */
export function withBasePath(href: string, basePath: string): string {
  const base = basePath.replace(/\/+$/, "");
  if (!base || !href.startsWith("/") || href.startsWith("//") || href.startsWith("/\\")) return href;
  if (href === base || href.startsWith(base + "/") || href.startsWith(base + "?") || href.startsWith(base + "#")) return href;
  return base + href;
}

let currentBase = ENV_BASE_PATH;
let hooked = false;
function ensureHooks() {
  if (hooked) return;
  hooked = true;
  // links that open a new tab must not get access to window.opener
  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (!(node instanceof HTMLAnchorElement)) return;
    if (node.getAttribute("target")) node.setAttribute("rel", "noopener noreferrer");
    const href = node.getAttribute("href");
    if (href) node.setAttribute("href", withBasePath(href.trim(), currentBase));
  });
}

/** Sanitises author-supplied HTML (browser only). Scripts, event handlers, javascript: URLs, forms, iframes… are stripped. */
export function sanitizeHtml(html: string, basePath: string = ENV_BASE_PATH): string {
  ensureHooks();
  currentBase = basePath;
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["style", "form", "input", "textarea", "select", "button", "iframe", "object", "embed"],
    ADD_ATTR: ["target"],
  });
}
