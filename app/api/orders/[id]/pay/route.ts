import { z } from "zod";
import { route } from "@/lib/bff";
import { ApiError, sf } from "@/lib/api";
import { guestTokenFor } from "@/lib/order-access";
import { PAYMENT_METHODS } from "@/lib/schemas";

export const dynamic = "force-dynamic";

const body = z.object({ paymentMethod: z.enum(PAYMENT_METHODS).exclude(["manual"]) }).strict();

/** Resume payment of a pending gateway order (guest token only: the backend authorises this call with that token). UNVERIFIED without gateway keys. */
export const POST = route({ body }, async ({ req, body: b, params }) => {
  const id = params.id;
  const token = /^[a-f\d]{24}$/i.test(id) ? guestTokenFor(req, id) : undefined;
  if (!token) throw new ApiError(404, "NOT_FOUND", "Order not found");
  return { data: await sf(`/orders/${id}/pay`, { method: "POST", body: { payToken: token, paymentMethod: b.paymentMethod } }) };
});
