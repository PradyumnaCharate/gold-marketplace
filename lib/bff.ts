import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { ZodType } from "zod";
import { ApiError } from "./api";
import { SITE_ORIGIN } from "./env";
import { originAllowed, SAFE_METHODS } from "./security";
import { applyEffect, runAuthed, type Effect } from "./session";

export interface Out {
  data?: unknown;
  status?: number;
  /** extra cookie writes for this response (order token, cart cookies, session cookies) */
  cookies?: (res: NextResponse) => void;
}

export interface Ctx<B> {
  req: NextRequest;
  body: B;
  params: Record<string, string>;
  effect: Effect;
  /** call the backend as the customer: refreshes the session when needed. required defaults to true. */
  authed: <T>(fn: (access?: string) => Promise<T>, required?: boolean) => Promise<T>;
}

interface Opts<B> {
  body?: ZodType<B>;
  /** skip the Origin check (read-only handlers only; every non-GET handler is checked) */
  noCsrf?: boolean;
}

export const NO_STORE = "no-store, max-age=0";

function reply(body: Record<string, unknown>, status: number, effect?: Effect, cookies?: Out["cookies"], req?: NextRequest) {
  const payload: Record<string, unknown> = { ...body };
  if (effect?.set?.accessToken && effect?.set?.refreshToken) {
    payload.session = { accessToken: effect.set.accessToken, refreshToken: effect.set.refreshToken };
  } else if (effect?.clear) {
    payload.sessionCleared = true;
  }
  const res = NextResponse.json(payload, { status, headers: { "Cache-Control": NO_STORE } });
  cookies?.(res);
  if (effect) applyEffect(res, effect, req);
  return res;
}

/**
 * Business refusals (wrong password, out of stock, delivery area, rate limits...) answer HTTP 200 with { error }, like part one,
 * so the browser console stays clean and the UI reads one shape. Real problems keep real statuses.
 */
export function failure(e: unknown, effect?: Effect, req?: NextRequest) {
  if (e instanceof ApiError) {
    const business = e.status >= 400 && e.status < 500;
    // a server-side failure never leaks the backend's wording or details
    if (!business) return reply({ error: { code: e.status === 503 ? "UNAVAILABLE" : "ERROR", message: e.status === 503 ? e.message : "Something went wrong. Please try again.", status: e.status } }, e.status, effect, undefined, req);
    return reply({ error: { code: e.code, message: e.message, status: e.status, details: e.details } }, 200, effect, undefined, req);
  }
  return reply({ error: { code: "ERROR", message: "Something went wrong. Please try again." } }, 500, effect, undefined, req);
}

export function route<B = undefined>(opts: Opts<B>, handler: (c: Ctx<B>) => Promise<Out>) {
  return async (req: NextRequest, rc?: { params?: Promise<Record<string, string>> }): Promise<NextResponse> => {
    const effect: Effect = {};
    try {
      if (!SAFE_METHODS.has(req.method) && !opts.noCsrf) {
        const allowed = [SITE_ORIGIN, req.nextUrl.origin];
        if (!originAllowed({ origin: req.headers.get("origin"), secFetchSite: req.headers.get("sec-fetch-site") }, allowed)) {
          return reply({ error: { code: "FORBIDDEN", message: "Cross-site request refused." } }, 403);
        }
      }
      let body = undefined as B;
      if (opts.body) {
        const parsed = opts.body.safeParse(await req.json().catch(() => null));
        if (!parsed.success) {
          const first = parsed.error.issues[0];
          return reply({ error: { code: "VALIDATION_ERROR", message: "Please check the form.", details: [{ path: first?.path.join("."), message: first?.message }] } }, 400);
        }
        body = parsed.data;
      }
      const params = (await rc?.params) ?? {};
      const out = await handler({ req, body, params, effect, authed: (fn, required = true) => runAuthed(req, effect, fn, required) });
      return reply({ data: out.data ?? null }, out.status ?? 200, effect, out.cookies, req);
    } catch (e) {
      return failure(e, effect, req);
    }
  };
}
