import { route } from "@/lib/bff";
import { sf } from "@/lib/api";
import { clearCartCookies } from "@/lib/cart-server";
import { clearSessionCookies, forgetRefreshes, readRefreshToken } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Revokes the refresh-token family on the backend, then clears every cookie that belongs to the session (a customer-owned cart is unreachable for a guest). */
export const POST = route({}, async ({ req, effect, authed }) => {
  const rt = readRefreshToken(req);
  try {
    await authed((a) => sf("/auth/logout", { method: "POST", accessToken: a, body: rt ? { refreshToken: rt } : {} }), true);
    forgetRefreshes();
  } catch {
    forgetRefreshes();
    // already signed out or the session was dead: the cookies are cleared either way
  }
  effect.set = undefined;
  effect.clear = true;
  return {
    data: { ok: true },
    cookies: (res) => {
      clearSessionCookies(res, req);
      clearCartCookies(res);
    },
  };
});
