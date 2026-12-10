import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { IS_PROD, SITE_ORIGIN } from "./env";
import { addOrderToken, parseOrderTokens } from "./orders-cookie";

/** Guest try-on identity, all httpOnly: the quota session id, and the per-job tokens (id -> token map, newest last). Never reach the browser's JavaScript. */
export const TRYON_SESSION = "gf_tryon_s";
export const TRYON_JOBS = "gf_tryon";
/** Guest home-visit booking tokens (id -> token map). */
export const BOOKINGS = "gf_bookings";

const SID = /^[a-f0-9]{32}$/;
const JOB_TOKEN = /^[\w-]{10,200}$/;
const isSecureReq = (req?: NextRequest) => {
  if (req) {
    const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    if (proto) return proto === "https";
    return req.nextUrl.protocol === "https:";
  }
  return IS_PROD;
};
const cookie = (maxAge: number, req?: NextRequest) => ({ httpOnly: true, sameSite: "lax" as const, secure: isSecureReq(req), path: "/", maxAge });

export const tryonSession = (req: NextRequest): string | undefined => {
  const fromHeader = req.headers.get("x-tryon-session")?.trim();
  if (fromHeader && SID.test(fromHeader)) return fromHeader;
  const v = req.cookies.get(TRYON_SESSION)?.value;
  return v && SID.test(v) ? v : undefined;
};
export const tryonToken = (req: NextRequest, jobId: string): string | undefined => {
  const fromHeader = req.headers.get("x-tryon-token")?.trim();
  if (fromHeader && JOB_TOKEN.test(fromHeader)) return fromHeader;
  return parseOrderTokens(req.cookies.get(TRYON_JOBS)?.value)[jobId];
};
export const bookingToken = (req: NextRequest, id: string): string | undefined => parseOrderTokens(req.cookies.get(BOOKINGS)?.value)[id];

export function rememberTryon(req: NextRequest, res: NextResponse, { sessionId, jobId, token }: { sessionId?: string; jobId?: string; token?: string }) {
  if (sessionId && SID.test(sessionId)) res.cookies.set(TRYON_SESSION, sessionId, cookie(60 * 60 * 24 * 30, req));
  if (jobId && token) res.cookies.set(TRYON_JOBS, addOrderToken(req.cookies.get(TRYON_JOBS)?.value, jobId, token), cookie(60 * 60 * 48, req));
}

export function rememberBooking(req: NextRequest, res: NextResponse, id: string, token: string) {
  res.cookies.set(BOOKINGS, addOrderToken(req.cookies.get(BOOKINGS)?.value, id, token), cookie(60 * 60 * 24 * 90, req));
}

/** A signed-file token is URL-safe and bounded: it ends up in a backend path. */
export const TOKEN_RE = /^[\w.~-]{10,700}$/;

/** The backend returns absolute file URLs on its own host: the browser only ever sees ours. */
export function proxied(url: string | null | undefined, kind: "tryon" | "cast"): string | null {
  if (!url) return null;
  const token = url.split("?")[0].split("/").pop() || "";
  if (!TOKEN_RE.test(token)) return null;
  // a TV cannot use a relative url (and has no cookies): cast urls are absolute on the public site origin
  return kind === "cast" ? `${SITE_ORIGIN}/api/cast/media/${token}` : `/api/tryon/file/${token}`;
}
