/**
 * Hero image source from the (admin-editable) site content. Returns "" when it is empty or not a usable source, so the caller
 * shows the bundled local image instead. Accepts http(s) URLs, root-relative paths and image data URIs only
 * (no javascript:, no other schemes, no whitespace-only values).
 */
export function resolveHeroImage(value: unknown): string {
  if (typeof value !== "string") return "";
  const v = value.trim();
  if (!v) return "";
  if (/^https?:\/\/[^\s]+$/i.test(v)) return v;
  if (/^\/(?!\/)[^\s]*$/.test(v)) return v;
  if (/^data:image\/(png|jpe?g|webp|gif|avif);base64,[a-z0-9+/=]+$/i.test(v)) return v;
  return "";
}
