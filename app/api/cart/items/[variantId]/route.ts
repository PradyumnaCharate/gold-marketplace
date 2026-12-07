import { z } from "zod";
import { route } from "@/lib/bff";
import { sf } from "@/lib/api";
import { cartGone, clearCartCookies, emptyCart, fetchCart, readCartCookies } from "@/lib/cart-server";

export const dynamic = "force-dynamic";

const body = z.object({ quantity: z.number().int().min(1).max(20) }).strict();
const vid = (s: string) => (/^[a-f\d]{24}$/i.test(s) ? s : "invalid");

export const PATCH = route({ body }, async ({ req, body: b, params, authed }) => {
  const { id, token } = readCartCookies(req);
  if (!id) return { data: emptyCart() };
  try {
    return {
      data: await authed(async (a) => {
        await sf(`/carts/${id}/items/${vid(params.variantId)}`, { method: "PATCH", cartToken: token, accessToken: a, body: b });
        return fetchCart(a, id, token);
      }, false),
    };
  } catch (e) {
    if (cartGone(e)) return { data: emptyCart(), cookies: clearCartCookies };
    throw e;
  }
});

export const DELETE = route({}, async ({ req, params, authed }) => {
  const { id, token } = readCartCookies(req);
  if (!id) return { data: emptyCart() };
  try {
    return {
      data: await authed(async (a) => {
        await sf(`/carts/${id}/items/${vid(params.variantId)}`, { method: "DELETE", cartToken: token, accessToken: a });
        return fetchCart(a, id, token);
      }, false),
    };
  } catch (e) {
    if (cartGone(e)) return { data: emptyCart(), cookies: clearCartCookies };
    throw e;
  }
});
