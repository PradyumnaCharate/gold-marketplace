"use client";
import { handKind, placementFor, type Part, type Pt } from "./geometry";
import { removeBackground } from "./cutout";

/** Same-origin url of the product photo: drawing a cross-origin image would taint the canvas and block saving it. */
export const sameOriginImage = (src: string, w = 640) => `/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=75`;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("IMAGE"));
    i.src = src;
  });
}

/**
 * The free "Quick preview": the product photo (background removed when it is a plain one) drawn on the shopper's photo at the
 * landmarks. Entirely in the browser, nothing is uploaded. Returns the composed canvas.
 */
export async function quickPreview(photo: HTMLCanvasElement, landmarks: Pt[], part: Part, product: { imageUrl: string; title: string; slug: string }): Promise<HTMLCanvasElement> {
  const img = await loadImage(sameOriginImage(product.imageUrl));
  const piece = document.createElement("canvas");
  piece.width = img.naturalWidth;
  piece.height = img.naturalHeight;
  const pc = piece.getContext("2d", { willReadFrequently: true })!;
  pc.drawImage(img, 0, 0);
  const id = pc.getImageData(0, 0, piece.width, piece.height);
  if (removeBackground(id.data, piece.width, piece.height)) pc.putImageData(id, 0, 0);

  const out = document.createElement("canvas");
  out.width = photo.width;
  out.height = photo.height;
  const ctx = out.getContext("2d")!;
  ctx.drawImage(photo, 0, 0);
  const p = placementFor(part, landmarks, out.width, out.height, piece.width / piece.height, handKind(product.title, product.slug));
  ctx.save();
  ctx.translate(p.cx, p.cy);
  ctx.rotate(p.rotation);
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = Math.max(2, p.width * 0.05);
  ctx.shadowOffsetY = Math.max(1, p.width * 0.025);
  ctx.drawImage(piece, -p.width / 2, -p.height / 2, p.width, p.height);
  ctx.restore();
  // honest label on the picture itself
  const fs = Math.max(12, Math.round(out.width * 0.028));
  ctx.font = `600 ${fs}px sans-serif`;
  const text = "Quick preview";
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(out.width - tw - fs * 1.4, out.height - fs * 2.2, tw + fs * 1.1, fs * 1.6);
  ctx.fillStyle = "#fff";
  ctx.fillText(text, out.width - tw - fs * 0.85, out.height - fs * 1.0);
  return out;
}
