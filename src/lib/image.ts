/**
 * Browser-side image helpers. Everything is downscaled to JPEG because images
 * are kept in browser storage, which only holds a few MB.
 * Transparent areas are flattened onto white (JPEG has no alpha channel).
 */

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("خواندن فایل ناموفق بود"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("تصویر نامعتبر است"));
      img.onload = () => resolve(img);
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

function drawScaled(img: HTMLImageElement, scale: number): HTMLCanvasElement {
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas در دسترس نیست");
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas;
}

/** Downscales to `maxWidth` and returns a JPEG data URL. */
export async function compressImage(file: File, maxWidth = 480, quality = 0.72): Promise<string> {
  const img = await loadImage(file);
  return drawScaled(img, Math.min(1, maxWidth / img.width)).toDataURL("image/jpeg", quality);
}

/** Even smaller variant for bulk uploads. */
export const compressImageBulk = (file: File) => compressImage(file, 360, 0.55);

/** Fits the longest side into `maxDimension` and lowers quality until the file is under `maxBytes`. */
export async function compressImageToBudget(
  file: File,
  { maxDimension = 1200, maxBytes = 400_000 } = {}
): Promise<{ src: string; size: number }> {
  const img = await loadImage(file);
  const canvas = drawScaled(img, Math.min(1, maxDimension / Math.max(img.width, img.height)));
  let quality = 0.72;
  let src = canvas.toDataURL("image/jpeg", quality);
  // a base64 data URL is ~1.37x the binary size
  while (src.length > maxBytes * 1.37 && quality > 0.4) {
    quality -= 0.08;
    src = canvas.toDataURL("image/jpeg", quality);
  }
  return { src, size: Math.round((src.length * 3) / 4) };
}
