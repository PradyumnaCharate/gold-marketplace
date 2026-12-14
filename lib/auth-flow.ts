import "server-only";
import type { NextRequest } from "next/server";
import type { Out } from "./bff";
import { claimGuestCart, readCartCookies, writeCartCookies } from "./cart-server";
import { setSessionCookies, type SessionTokens } from "./session";

/** Successful login, OTP verification or Google sign-in: set the session cookies and hand the guest cart to the customer. */
export async function sessionOut(req: NextRequest, s: SessionTokens): Promise<Out> {
  const claimed = await claimGuestCart(req, s.accessToken);
  const cartId = readCartCookies(req).id;
  return {
    data: {
      customer: s.customer ?? null,
      cartClaimed: claimed === "claimed",
      session: { accessToken: s.accessToken, refreshToken: s.refreshToken },
    },
    cookies: (res) => {
      setSessionCookies(res, s, req);
      if (claimed === "claimed" && cartId) writeCartCookies(res, cartId, null);
    },
  };
}
