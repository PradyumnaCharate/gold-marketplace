import type { HomeTrySlotDay } from "./types";

export const BOOKING_STATUS: Record<string, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  out_for_delivery: "On the way",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "Missed",
};
export const statusText = (s: string) => BOOKING_STATUS[s] || s.replace(/_/g, " ");

/** "10:30" to "10:30 am". */
export function clock12(t: string): string {
  const [h, m] = t.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return t;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

export const windowLabel = (start: string, end?: string) => (end ? `${clock12(start)} to ${clock12(end)}` : clock12(start));

/** "Fri, 5 Dec" from a plain YYYY-MM-DD (no time zone maths: the date is already the shop's). */
export function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

export const seatsLeft = (days: HomeTrySlotDay[], date: string, start: string) => days.find((d) => d.date === date)?.windows.find((w) => w.start === start)?.remaining ?? 0;

/** The most pieces the shopper can shortlist: never more than 5, nor than the shop allows. */
export const shortlistLimit = (shopMax: number | undefined, cap = 5) => Math.max(1, Math.min(cap, Number.isFinite(shopMax) ? (shopMax as number) : cap));

export interface ProblemLine {
  variantId: string;
  reason: string;
}
export const bookingError = (code: string, details?: unknown): { text: string; slot?: boolean; login?: boolean; problems?: ProblemLine[] } => {
  switch (code) {
    case "SLOT_FULL":
    case "SLOT_UNAVAILABLE":
      return { text: "That time has just been taken. Please pick another slot.", slot: true };
    case "TOO_MANY_ITEMS":
      return { text: `You can try at most ${(details as { max?: number } | undefined)?.max ?? 5} pieces at home. Please remove one.` };
    case "ITEM_UNAVAILABLE":
      return { text: "Some pieces are not available for a home visit right now. We removed them from your shortlist.", problems: Array.isArray(details) ? (details as ProblemLine[]) : [] };
    case "AREA_NOT_SERVED":
    case "CITY_REQUIRED":
      return { text: "Home visits are available only in the cities listed above. Please choose one of them." };
    case "LOGIN_REQUIRED":
    case "UNAUTHENTICATED":
      return { text: "Please log in to book a home visit.", login: true };
    case "VALIDATION_ERROR":
      return { text: "Please check the details and try again." };
    case "RATE_LIMITED":
      return { text: "Too many attempts. Please wait a few minutes and try again." };
    default:
      return { text: "We could not book the visit. Please try again." };
  }
};
