import { route } from "@/lib/bff";
import { ApiError, sf } from "@/lib/api";
import { clearSessionCookies, readAccessToken, readRefreshToken, type Customer } from "@/lib/session";

export const dynamic = "force-dynamic";

export const GET = route({}, async ({ req, effect, authed }) => {
  if (!readAccessToken(req) && !readRefreshToken(req)) {
    effect.clear = true;
    return { data: { customer: null }, cookies: (res) => clearSessionCookies(res, req) };
  }
  try {
    const customer = await authed((a) => sf<Customer>("/auth/me", { accessToken: a }), true);
    return { data: { customer } };
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      effect.clear = true;
      return { data: { customer: null }, cookies: (res) => clearSessionCookies(res, req) };
    }
    throw e;
  }
});
