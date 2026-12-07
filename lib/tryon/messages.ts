import type { BodyPart } from "../types";

export const TIPS: Record<BodyPart, string[]> = {
  ear: ["Face the camera so your whole face is in the picture.", "Tuck your hair behind the ear.", "Use soft, even light, a window works well."],
  neck: ["Show your face, neck and shoulders.", "Wear a plain, open neckline.", "Keep your chin level and the light even."],
  hand: ["Hold your open hand in front of the camera.", "Spread your fingers a little.", "Use a plain background and good light."],
};

export const PART_LABEL: Record<BodyPart, string> = { ear: "ear", neck: "neck", hand: "hand" };

/** Why a finished job failed, in words for the shopper. */
export const FAIL_REASONS: Record<string, string> = {
  SAFETY_BLOCKED: "We could not use this photo. Please try a different one.",
  TIMEOUT: "Creating the preview took too long. Please try again.",
  PROVIDER_ERROR: "The preview could not be created this time. Please try again in a moment.",
  NO_PRODUCT_IMAGE: "This piece does not have a picture we can use for a preview yet.",
  PHOTO_MISSING: "Your photo is no longer stored. Please add it again.",
  EXPIRED: "This preview has expired. Please create a new one.",
};

const timeOf = (iso?: string) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(+d) ? d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "";
};

/** Words for a refused request from POST /api/tryon. `fallback` says whether the on-device quick preview is still an option. */
export function createError(code: string, details?: unknown): { text: string; quick: boolean } {
  switch (code) {
    case "TRYON_LIMIT": {
      const at = timeOf((details as { resetsAt?: string } | undefined)?.resetsAt);
      return { text: `You have used all your AI previews for today${at ? `. They come back after ${at} tomorrow` : ""}. The quick preview on this device is still free.`, quick: true };
    }
    case "TRYON_BUSY":
      return { text: "Previews are very busy right now. Please try again in a minute, or use the quick preview on this device.", quick: true };
    case "TRYON_UNAVAILABLE":
    case "BODY_PART_MISMATCH":
      return { text: "A preview is not available for this piece right now.", quick: false };
    case "SAFETY_BLOCKED":
      return { text: FAIL_REASONS.SAFETY_BLOCKED, quick: false };
    case "PHOTO_TOO_LARGE":
      return { text: "That photo is too large. Please choose a smaller one.", quick: false };
    case "CONSENT_REQUIRED":
      return { text: "Please agree to the photo notice to continue.", quick: false };
    case "NETWORK":
      return { text: "Network problem. Please check your connection and try again.", quick: true };
    default:
      return { text: "We could not create the preview. Please try again.", quick: true };
  }
}
