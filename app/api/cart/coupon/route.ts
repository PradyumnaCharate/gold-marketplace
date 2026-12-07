import { z } from "zod";
import { route } from "@/lib/bff";
import { ApiError, sf } from "@/lib/api";
import { fetchCart, readCartCookies } from "@/lib/cart-server";

export const dynamic = "force-dynamic";

const body = z.object({ code: z.string().trim().min(1, "Enter a code.").max(40), city: z.string().trim().max(80).optional() }).strict();

export const POST = route({ body }, async ({ req, body: b, authed }) => {
  const { id, token } = readCartCookies(req);
  if (!id) throw new ApiError(422, "EMPTY_CART", "Your cart is empty.");
  return {
    data: await authed(async (a) => {
      await sf(`/carts/${id}/coupon`, { method: "POST", cartToken: token, accessToken: a, body: { code: b.code } });
      return fetchCart(a, id, token, { city: b.city });
    }, false),
  };
});

export const DELETE = route({}, async ({ req, authed }) => {
  const { id, token } = readCartCookies(req);
  if (!id) throw new ApiError(422, "EMPTY_CART", "Your cart is empty.");
  const city = req.nextUrl.searchParams.get("city")?.slice(0, 80) || undefined;
  return {
    data: await authed(async (a) => {
      await sf(`/carts/${id}/coupon`, { method: "DELETE", cartToken: token, accessToken: a });
      return fetchCart(a, id, token, { city });
    }, false),
  };
});
