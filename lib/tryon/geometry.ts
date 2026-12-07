/** Pure geometry for the quick preview and the photo checks. Landmarks are normalised (0..1) like MediaPipe returns them. */
export interface Pt {
  x: number;
  y: number;
}
export type Part = "ear" | "neck" | "hand";
export interface Placement {
  /** pixels of the photo */
  cx: number;
  cy: number;
  width: number;
  height: number;
  /** radians, clockwise */
  rotation: number;
}
export type CheckCode = "NO_FACE" | "NO_HAND" | "TOO_SMALL" | "TOO_DARK" | "TOO_BRIGHT" | "SIDE_FACE" | "UNAVAILABLE";

// MediaPipe face mesh: 234 / 454 are the left / right edge of the face (at the ears), 152 the chin, 10 the top of the forehead, 1 the nose tip.
const LEFT = 234;
const RIGHT = 454;
const CHIN = 152;
const TOP = 10;
const NOSE = 1;

const px = (p: Pt, W: number, H: number): Pt => ({ x: p.x * W, y: p.y * H });
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Which ear shows most: the one farther from the nose (the face is turned away from it less). */
export function visibleEar(face: Pt[]): "left" | "right" {
  const nose = face[NOSE];
  return Math.abs(face[LEFT].x - nose.x) >= Math.abs(face[RIGHT].x - nose.x) ? "left" : "right";
}

export function faceBox(face: Pt[]) {
  const xs = face.map((p) => p.x);
  const ys = face.map((p) => p.y);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

export function handBox(hand: Pt[]) {
  const xs = hand.map((p) => p.x);
  const ys = hand.map((p) => p.y);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/** The face is too small when it spans less than 18% of the photo's width and 22% of its height. */
export const faceTooSmall = (face: Pt[]) => {
  const b = faceBox(face);
  return b.w < 0.18 && b.h < 0.22;
};
export const handTooSmall = (hand: Pt[]) => Math.max(handBox(hand).w, handBox(hand).h) < 0.2;

/** A face seen from the side: the nose is almost over one cheek edge, so there is no front view. */
export function faceTurnedAway(face: Pt[]): boolean {
  const l = Math.abs(face[NOSE].x - face[LEFT].x);
  const r = Math.abs(face[RIGHT].x - face[NOSE].x);
  return Math.min(l, r) / Math.max(l, r, 1e-6) < 0.12;
}

/** Mean luma 0..255 of RGBA pixels (sampled), for "too dark" / "too bright". */
export function meanLuma(rgba: Uint8ClampedArray | number[], step = 16): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 2 < rgba.length; i += 4 * step) {
    sum += 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
    n += 1;
  }
  return n ? sum / n : 0;
}
export const lumaVerdict = (m: number): "TOO_DARK" | "TOO_BRIGHT" | null => (m < 40 ? "TOO_DARK" : m > 225 ? "TOO_BRIGHT" : null);

/** Fit a piece of aspect ratio `aspect` (w/h) at a target width, but never taller than `maxH`. */
function fit(targetW: number, aspect: number, maxH: number) {
  let width = targetW;
  let height = width / aspect;
  if (height > maxH) {
    height = maxH;
    width = height * aspect;
  }
  return { width, height };
}

export function earPlacement(face: Pt[], W: number, H: number, aspect: number): Placement {
  const side = visibleEar(face);
  const ear = px(face[side === "left" ? LEFT : RIGHT], W, H);
  const l = px(face[LEFT], W, H);
  const r = px(face[RIGHT], W, H);
  const faceW = dist(l, r);
  const faceH = dist(px(face[TOP], W, H), px(face[CHIN], W, H));
  const { width, height } = fit(faceW * 0.14, aspect, faceH * 0.3);
  const lobeY = ear.y + faceH * 0.1;
  const outward = (side === "left" ? -1 : 1) * faceW * 0.01;
  return { cx: ear.x + outward, cy: lobeY + height / 2, width, height, rotation: Math.atan2(r.y - l.y, r.x - l.x) };
}

export function neckPlacement(face: Pt[], W: number, H: number, aspect: number): Placement {
  const chin = px(face[CHIN], W, H);
  const l = px(face[LEFT], W, H);
  const r = px(face[RIGHT], W, H);
  const faceW = dist(l, r);
  const faceH = dist(px(face[TOP], W, H), chin);
  const { width, height } = fit(faceW * 0.95, aspect, faceH * 0.75);
  const top = chin.y + faceH * 0.3;
  return { cx: chin.x, cy: Math.min(H - height / 2, top + height / 2), width, height, rotation: Math.atan2(r.y - l.y, r.x - l.x) };
}

// Hand: 0 wrist, 9 middle-finger knuckle, 13 / 14 the ring finger's knuckle and first joint.
export function ringPlacement(hand: Pt[], W: number, H: number, aspect: number): Placement {
  const a = px(hand[13], W, H);
  const b = px(hand[14], W, H);
  const len = dist(a, b);
  const { width, height } = fit(len * 1.15, aspect, len * 1.6);
  return { cx: a.x + (b.x - a.x) * 0.5, cy: a.y + (b.y - a.y) * 0.5, width, height, rotation: Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2 };
}

export function bangleCenter(hand: Pt[], W: number, H: number, aspect: number): Placement {
  const wrist = px(hand[0], W, H);
  const mid = px(hand[9], W, H);
  const palm = dist(wrist, mid);
  const { width, height } = fit(palm * 0.9, aspect, palm * 0.9);
  const dir = Math.atan2(wrist.y - mid.y, wrist.x - mid.x);
  return { cx: wrist.x + Math.cos(dir) * palm * 0.12, cy: wrist.y + Math.sin(dir) * palm * 0.12, width, height, rotation: dir + Math.PI / 2 };
}

export const handKind = (title: string, slug: string): "ring" | "bangle" => (/bangle|bracelet|kada|kangan|cuff/i.test(`${title} ${slug}`) ? "bangle" : "ring");

export function placementFor(part: Part, lm: Pt[], W: number, H: number, aspect: number, kind: "ring" | "bangle" = "ring"): Placement {
  if (part === "ear") return earPlacement(lm, W, H, aspect);
  if (part === "neck") return neckPlacement(lm, W, H, aspect);
  return kind === "bangle" ? bangleCenter(lm, W, H, aspect) : ringPlacement(lm, W, H, aspect);
}
