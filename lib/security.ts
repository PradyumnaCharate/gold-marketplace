/** Pure CSRF origin check (no server-only imports so it can be unit tested). */
export interface OriginInput {
  origin?: string | null;
  secFetchSite?: string | null;
}

/**
 * A state-changing request is accepted when its Origin is one of ours. Browsers always send Origin on cross-origin
 * and on same-origin non-GET fetches. Without Origin we only accept an explicit same-origin Fetch-Metadata header
 * (curl-style callers with neither are refused: they have no cookies of ours anyway, and refusing is the safe default).
 */
export function originAllowed(h: OriginInput, allowed: string[]): boolean {
  if (h.origin) return h.origin !== "null" && allowed.includes(h.origin);
  return h.secFetchSite === "same-origin";
}

export const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Only same-site relative paths may be used as a post-login destination (no open redirect). */
export function safeNext(next: string | null | undefined, fallback = "/account"): string {
  if (!next || typeof next !== "string") return fallback;
  // browsers strip tabs/newlines and treat "\\" as "/" inside URLs: "/\t/evil.com" would become "//evil.com"
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\") || /[\u0000-\u001f\u007f]/.test(next)) return fallback;
  if (next.startsWith("/api/")) return fallback;
  return next.slice(0, 300);
}

/** A query parameter as one trimmed string (the first when repeated), bounded; null when absent. */
export function param(v: string | string[] | undefined): string | null {
  const x = Array.isArray(v) ? v[0] : v;
  return typeof x === "string" && x.length > 0 ? x.slice(0, 300) : null;
}
