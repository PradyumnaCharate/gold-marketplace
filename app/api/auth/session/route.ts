import { route } from "@/lib/bff";
import { ApiError, sf } from "@/lib/api";
import { AT, clearSessionCookies, RT, type Customer } from "@/lib/session";

export const dynamic = "force-dynamic";

export const GET = route({}, async ({ req, authed }) => {
  if (!req.cookies.get(AT) && !req.cookies.get(RT)) return { data: { customer: null }, cookies: clearSessionCookies };
  try {
    const customer = await authed((a) => sf<Customer>("/auth/me", { accessToken: a }), true);
    return { data: { customer } };
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return { data: { customer: null }, cookies: clearSessionCookies };
    throw e;
  }
});
