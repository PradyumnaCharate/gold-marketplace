import { z } from "zod";
import { route } from "@/lib/bff";
import { sf } from "@/lib/api";
import { ensureCart, fetchCart } from "@/lib/cart-server";

export const dynamic = "force-dynamic";

const body = z.object({ variantId: z.string().regex(/^[a-f\d]{24}$/i), quantity: z.number().int().min(1).max(20).default(1) }).strict();

export const POST = route({ body }, async ({ req, body: b, authed }) => {
  return authed(async (a) => {
    const cart = await ensureCart(req, a);
    await sf(`/carts/${cart.id}/items`, { method: "POST", cartToken: cart.token, accessToken: a, body: b });
    return { data: await fetchCart(a, cart.id, cart.token), cookies: cart.cookies };
  }, false);
});
