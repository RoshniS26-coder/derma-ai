import type { Region } from "./api";

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  quality = 0.95
): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("toBlob failed"))),
      "image/jpeg",
      quality
    )
  );
}

/** Extract the treatment region as a JPEG blob — the only pixels ever uploaded. */
export async function cropToBlob(
  img: HTMLImageElement,
  region: Region
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = region.w;
  canvas.height = region.h;
  canvas
    .getContext("2d")!
    .drawImage(img, region.x, region.y, region.w, region.h, 0, 0, region.w, region.h);
  return canvasToBlob(canvas);
}

/**
 * Stitch the AI-edited crop back onto the original at its exact source
 * coordinates with a feathered mask, blended at `intensity` (0..1).
 *
 * This IS the intensity slider: one API generation, client-side compositing —
 * never an API call per slider position (locked decision).
 */
export function stitchAndBlend(
  target: HTMLCanvasElement,
  original: HTMLImageElement,
  simCrop: HTMLImageElement,
  region: Region,
  intensity: number
): void {
  target.width = original.naturalWidth;
  target.height = original.naturalHeight;
  const ctx = target.getContext("2d")!;
  ctx.drawImage(original, 0, 0);
  if (intensity <= 0) return;

  const feather = Math.max(8, Math.round(Math.min(region.w, region.h) * 0.06));

  const patch = document.createElement("canvas");
  patch.width = region.w;
  patch.height = region.h;
  const pctx = patch.getContext("2d")!;
  pctx.drawImage(simCrop, 0, 0, region.w, region.h);

  // Feather: blur a solid inset rect into an alpha mask, keep patch ∩ mask.
  const mask = document.createElement("canvas");
  mask.width = region.w;
  mask.height = region.h;
  const mctx = mask.getContext("2d")!;
  mctx.filter = `blur(${feather}px)`;
  mctx.fillStyle = "#000";
  mctx.fillRect(feather, feather, region.w - 2 * feather, region.h - 2 * feather);
  pctx.globalCompositeOperation = "destination-in";
  pctx.drawImage(mask, 0, 0);

  ctx.globalAlpha = intensity;
  ctx.drawImage(patch, region.x, region.y);
  ctx.globalAlpha = 1;
}
