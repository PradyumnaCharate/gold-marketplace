import { z } from "zod";
import { route } from "@/lib/bff";
import { ApiError, sf } from "@/lib/api";
import { readCartCookies } from "@/lib/cart-server";

export const dynamic = "force-dynamic";

const body = z.object({ city: z.string().trim().min(1, "Enter your city.").max(80) }).strict();

interface Quote {
  methodId: string;
  name: string;
  amountMinor: number;
  minDeliveryDays?: number;
  maxDeliveryDays?: number;
}

export const POST = route({ body }, async ({ req, body: b, authed }) => {
  const { id, token } = readCartCookies(req);
  if (!id) throw new ApiError(422, "EMPTY_CART", "Your cart is empty.");
  const r = await authed((a) => sf<{ required: boolean; quotes: Quote[] }>("/shipping/quotes", { method: "POST", cartToken: token, accessToken: a, body: { cartId: id, country: "IN", city: b.city } }), false);
  return { data: r };
});
