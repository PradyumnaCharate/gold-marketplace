"use client";
/** Browser-side photo preparation: decode (EXIF rotation applied), longest side 1280, re-encoded as JPEG (which drops EXIF/GPS), at most ~4 MB. */
export const MAX_SIDE = 1280;
export const MAX_BYTES = 4 * 1024 * 1024;

export interface Prepared {
  blob: Blob;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

const toBlob = (c: HTMLCanvasElement, q: number) => new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", q));

export async function preparePhoto(file: File): Promise<Prepared> {
  if (!/^image\//.test(file.type) && file.type !== "") throw new Error("NOT_IMAGE");
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("NOT_IMAGE");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const width = Math.max(1, Math.round(bmp.width * scale));
  const height = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("NOT_IMAGE");
  ctx.fillStyle = "#fff"; // a transparent PNG would turn black as a JPEG
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bmp, 0, 0, width, height);
  bmp.close?.();
  let blob: Blob | null = null;
  for (const q of [0.9, 0.8, 0.7, 0.55]) {
    blob = await toBlob(canvas, q);
    if (blob && blob.size <= MAX_BYTES) break;
  }
  if (!blob || blob.size > MAX_BYTES) throw new Error("TOO_LARGE");
  return { blob, canvas, width, height };
}
