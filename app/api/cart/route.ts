import { route } from "@/lib/bff";
import { cartGone, clearCartCookies, emptyCart, fetchCart, readCartCookies } from "@/lib/cart-server";

export const dynamic = "force-dynamic";

export const GET = route({}, async ({ req, authed }) => {
  const { id, token } = readCartCookies(req);
  if (!id) return { data: emptyCart() };
  const city = req.nextUrl.searchParams.get("city")?.trim().slice(0, 80) || undefined;
  const methodId = req.nextUrl.searchParams.get("method");
  try {
    const cart = await authed((a) => fetchCart(a, id, token, { city, methodId: methodId && /^[a-f\d]{24}$/i.test(methodId) ? methodId : undefined }), false);
    return { data: cart };
  } catch (e) {
    if (cartGone(e)) return { data: emptyCart(), cookies: clearCartCookies };
    throw e;
  }
});
