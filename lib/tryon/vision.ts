"use client";
import { faceTooSmall, faceTurnedAway, handTooSmall, lumaVerdict, meanLuma, type CheckCode, type Part, type Pt } from "./geometry";

/** Words for each failed check: say exactly what to fix. */
export const CHECK_MESSAGES: Record<CheckCode, string> = {
  NO_FACE: "We could not find a face in this photo. Face the camera, keep your whole face in the picture and tuck your hair back.",
  NO_HAND: "We could not find a hand in this photo. Hold your open hand in front of the camera with the fingers spread, palm or back facing the lens.",
  TOO_SMALL: "You look too far away. Move closer so your face or hand fills more of the photo.",
  TOO_DARK: "This photo is too dark. Move to a brighter place or face a window.",
  TOO_BRIGHT: "This photo is too bright. Step out of direct sunlight or the glare.",
  SIDE_FACE: "Turn your face towards the camera so the ear and neck are both visible.",
  UNAVAILABLE: "",
};

export type Check = { ok: true; landmarks: Pt[] | null; checked: boolean } | { ok: false; code: Exclude<CheckCode, "UNAVAILABLE">; message: string };

const BASE = "/mediapipe";

interface Landmarker {
  detect: (img: HTMLCanvasElement) => { faceLandmarks?: Pt[][]; landmarks?: Pt[][] };
}
const loading: Partial<Record<"face" | "hand", Promise<Landmarker | null>>> = {};

/** Loads the MediaPipe runtime and model on demand, from our own origin (public/mediapipe). Null when it cannot be loaded: the check is then skipped. */
function load(kind: "face" | "hand"): Promise<Landmarker | null> {
  loading[kind] ||= (async () => {
    try {
      const vision = await import("@mediapipe/tasks-vision");
      const fileset = await vision.FilesetResolver.forVisionTasks(`${BASE}/wasm`);
      const baseOptions = { modelAssetPath: `${BASE}/models/${kind}_landmarker.task` };
      if (kind === "face") {
        const lm = await vision.FaceLandmarker.createFromOptions(fileset, { baseOptions, runningMode: "IMAGE", numFaces: 1 });
        return { detect: (img) => ({ faceLandmarks: lm.detect(img).faceLandmarks as Pt[][] }) };
      }
      const lm = await vision.HandLandmarker.createFromOptions(fileset, { baseOptions, runningMode: "IMAGE", numHands: 1 });
      return { detect: (img) => ({ landmarks: lm.detect(img).landmarks as Pt[][] }) };
    } catch {
      delete loading[kind];
      return null;
    }
  })();
  return loading[kind]!;
}

/** Start downloading the model while the shopper is still choosing a photo. */
export const warmUp = (part: Part) => void load(part === "hand" ? "hand" : "face");

/**
 * Quality check before upload. Face (ear, neck) or hand must be found, large enough, lit. If the models cannot load (offline, blocked)
 * the photo is let through unchecked: the server still validates it.
 */
export async function checkPhoto(part: Part, canvas: HTMLCanvasElement): Promise<Check> {
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const verdict = lumaVerdict(meanLuma(ctx.getImageData(0, 0, canvas.width, canvas.height).data));
    if (verdict) return { ok: false, code: verdict, message: CHECK_MESSAGES[verdict] };
  }
  const lm = await load(part === "hand" ? "hand" : "face");
  if (!lm) return { ok: true, landmarks: null, checked: false };
  const r = lm.detect(canvas);
  if (part === "hand") {
    const hand = r.landmarks?.[0];
    if (!hand) return { ok: false, code: "NO_HAND", message: CHECK_MESSAGES.NO_HAND };
    if (handTooSmall(hand)) return { ok: false, code: "TOO_SMALL", message: CHECK_MESSAGES.TOO_SMALL };
    return { ok: true, landmarks: hand, checked: true };
  }
  const face = r.faceLandmarks?.[0];
  if (!face) return { ok: false, code: "NO_FACE", message: CHECK_MESSAGES.NO_FACE };
  if (faceTooSmall(face)) return { ok: false, code: "TOO_SMALL", message: CHECK_MESSAGES.TOO_SMALL };
  if (faceTurnedAway(face)) return { ok: false, code: "SIDE_FACE", message: CHECK_MESSAGES.SIDE_FACE };
  return { ok: true, landmarks: face, checked: true };
}
