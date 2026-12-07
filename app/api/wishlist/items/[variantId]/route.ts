import { route } from "@/lib/bff";
import { ApiError, sf } from "@/lib/api";

export const dynamic = "force-dynamic";

export const DELETE = route({}, async ({ params, authed }) => {
  if (!/^[a-f\d]{24}$/i.test(params.variantId)) throw new ApiError(404, "NOT_FOUND", "Item not in wishlist");
  return { data: await authed((a) => sf(`/wishlist/items/${params.variantId}`, { method: "DELETE", accessToken: a })) };
});
