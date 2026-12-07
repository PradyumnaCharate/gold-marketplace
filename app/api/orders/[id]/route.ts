import { route } from "@/lib/bff";
import { ApiError, sf } from "@/lib/api";
import { guestTokenFor } from "@/lib/order-access";

export const dynamic = "force-dynamic";

/** The order of the signed-in customer, or a guest's order with the token held in the httpOnly cookie. Anyone else gets 404 from the backend. */
export const GET = route({}, async ({ req, params, authed }) => {
  const id = params.id;
  if (!/^[a-f\d]{24}$/i.test(id)) throw new ApiError(404, "NOT_FOUND", "Order not found");
  const token = guestTokenFor(req, id);
  return { data: await authed((a) => sf(`/orders/${id}`, { accessToken: a, orderToken: token }), false) };
});
