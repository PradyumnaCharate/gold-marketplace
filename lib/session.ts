import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { ApiError, sf } from "./api";
import { IS_PROD } from "./env";
import { createRefreshGate } from "./refresh-gate";

export const AT = "gf_at";
export const RT = "gf_rt";
/** A non-secret hint ("1") so the browser knows whether to ask for the session at all. It is not a token. */
export const FLAG = "gf_in";

const ACCESS_MAX_AGE = 14 * 60; // the backend access token lives 15 minutes
const REFRESH_MAX_AGE = 14 * 24 * 60 * 60;

export interface Customer {
  id: string;
  email: string;
  name: string;
  phone?: string;
  emailVerified: boolean;
  acceptsMarketing: boolean;
  hasPassword: boolean;
  isGuest: boolean;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  customer?: Customer;
}

export interface Effect {
  set?: SessionTokens;
  clear?: boolean;
}

const gate = createRefreshGate<SessionTokens>(async (rt) => {
  try {
    return await sf<SessionTokens>("/auth/refresh", { method: "POST", body: { refreshToken: rt } });
  } catch (e) {
    // invalid, expired or reused (the backend then revokes the whole family): the session is over. Rate limits and outages are not.
    if (e instanceof ApiError && (e.status === 401 || e.status === 400 || e.status === 403)) return null;
    throw e;
  }
});

/** Logout: nothing cached may outlive the revoked session. */
export const forgetRefreshes = () => gate.reset();

const isSecureReq = (req?: NextRequest) => {
  if (req) {
    const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    if (proto) return proto === "https";
    return req.nextUrl.protocol === "https:";
  }
  return IS_PROD;
};
const baseCookie = (req?: NextRequest) => ({ sameSite: "lax" as const, secure: isSecureReq(req), path: "/" });

export function readAccessToken(req: NextRequest): string | undefined {
  const auth = req.headers.get("authorization");
  if (auth && /^Bearer\s+\S+/i.test(auth)) return auth.replace(/^Bearer\s+/i, "").trim();
  return req.cookies.get(AT)?.value;
}

export function readRefreshToken(req: NextRequest): string | undefined {
  const header = req.headers.get("x-refresh-token")?.trim();
  if (header) return header;
  return req.cookies.get(RT)?.value;
}

export function setSessionCookies(res: NextResponse, t: SessionTokens, req?: NextRequest) {
  const opts = baseCookie(req);
  res.cookies.set(AT, t.accessToken, { ...opts, httpOnly: true, maxAge: ACCESS_MAX_AGE });
  res.cookies.set(RT, t.refreshToken, { ...opts, httpOnly: true, maxAge: REFRESH_MAX_AGE });
  res.cookies.set(FLAG, "1", { ...opts, httpOnly: false, maxAge: REFRESH_MAX_AGE });
}

export function clearSessionCookies(res: NextResponse, req?: NextRequest) {
  const opts = baseCookie(req);
  for (const n of [AT, RT, FLAG]) res.cookies.set(n, "", { ...opts, httpOnly: n !== FLAG, maxAge: 0 });
}

export function applyEffect(res: NextResponse, effect: Effect, req?: NextRequest) {
  if (effect.set) setSessionCookies(res, effect.set, req);
  else if (effect.clear) clearSessionCookies(res, req);
}

/**
 * Run a backend call as the signed-in customer. Missing/expired access token: refresh transparently (serialised, see refresh-gate).
 * A 401 from the backend triggers one refresh and one retry. A failed refresh clears the session.
 * required=false runs the call anonymously when there is no usable session.
 */
export async function runAuthed<T>(req: NextRequest, effect: Effect, fn: (access?: string) => Promise<T>, required: boolean): Promise<T> {
  let at = readAccessToken(req);
  const rt = readRefreshToken(req);
  const refresh = async (): Promise<string | undefined> => {
    if (!rt) return undefined;
    const t = await gate(rt);
    if (!t) {
      effect.set = undefined;
      effect.clear = true;
      return undefined;
    }
    effect.set = t;
    effect.clear = false;
    return t.accessToken;
  };
  if (!at) at = await refresh();
  if (!at) {
    if (required) throw new ApiError(401, "UNAUTHENTICATED", "Please log in to continue.");
    return fn(undefined);
  }
  try {
    return await fn(at);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && rt && !effect.set) {
      const next = await refresh();
      if (next) return fn(next);
      if (required) throw e;
      return fn(undefined);
    }
    throw e;
  }
}
