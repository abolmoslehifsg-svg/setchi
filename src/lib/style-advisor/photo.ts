/**
 * Photo preparation before upload. Re-encoding through a canvas shrinks the file (long side <= 1280 px) and drops EXIF
 * (GPS position, camera, date). Where the browser can not do it (old browser, tests), the original file is used unchanged.
 */
import { validatePhotoFile } from "./profile";

export const PHOTO_MAX_SIDE = 1280;

export type PreparedPhoto = { blob: Blob; mime: string };

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const original: PreparedPhoto = { blob: file, mime: file.type };
  try {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") return original;
    const bmp = await createImageBitmap(file);
    const r = Math.min(1, PHOTO_MAX_SIDE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * r));
    canvas.height = Math.max(1, Math.round(bmp.height * r));
    const ctx = canvas.getContext("2d");
    if (!ctx) return original;
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.85));
    if (!blob || blob.size === 0 || validatePhotoFile({ type: blob.type, size: blob.size })) return original;
    return { blob, mime: "image/jpeg" };
  } catch {
    return original;
  }
}
