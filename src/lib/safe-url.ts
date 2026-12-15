/** URL allow-lists for values that come from editable content (CMS, site settings). */

const LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);
const MEDIA_PROTOCOLS = new Set(["http:", "https:"]);

function protocolOf(url: string): string | null {
  // Strip control chars / whitespace browsers ignore inside the scheme ("java\nscript:").
  const cleaned = url.trim().replace(/[\u0000-\u001f\u007f\s]+/g, "");
  const m = /^([a-z][a-z0-9+.-]*:)/i.exec(cleaned);
  return m ? m[1].toLowerCase() : null;
}

/** `//host` and `/\\host` are both read by browsers as another origin. */
const isProtocolRelative = (v: string) => /^[/\\]{2}/.test(v) || /^\/\\/.test(v);

/** Link target: relative paths, #anchors, http(s), mailto, tel. Anything else → "#". */
export function safeHref(url: string | undefined | null): string {
  const value = (url ?? "").trim();
  if (!value) return "#";
  const proto = protocolOf(value);
  if (proto === null) return isProtocolRelative(value) ? "#" : value;
  return LINK_PROTOCOLS.has(proto) ? value : "#";
}

/** Image/video source: relative, http(s), or an inline data:image/* URL. */
export function safeMediaSrc(url: string | undefined | null): string {
  const value = (url ?? "").trim();
  if (!value) return "";
  const proto = protocolOf(value);
  if (proto === null) return isProtocolRelative(value) ? "" : value;
  if (MEDIA_PROTOCOLS.has(proto)) return value;
  if (proto === "data:" && /^data:(image\/(png|jpe?g|gif|webp|avif)|video\/(mp4|webm));/i.test(value)) {
    return value;
  }
  return "";
}

/** True for same-site paths that should use next/link instead of <a>. */
export const isInternalHref = (href: string) => href.startsWith("/") && !isProtocolRelative(href);
