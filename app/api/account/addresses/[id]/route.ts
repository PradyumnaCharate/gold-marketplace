import { route } from "@/lib/bff";
import { ApiError, sf } from "@/lib/api";
import { addressPatchSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

const oid = (s: string) => {
  if (!/^[a-f\d]{24}$/i.test(s)) throw new ApiError(404, "NOT_FOUND", "Address not found");
  return s;
};

export const PATCH = route({ body: addressPatchSchema }, async ({ body, params, authed }) => ({
  data: await authed((a) => sf(`/addresses/${oid(params.id)}`, { method: "PATCH", accessToken: a, body })),
}));

export const DELETE = route({}, async ({ params, authed }) => ({ data: await authed((a) => sf(`/addresses/${oid(params.id)}`, { method: "DELETE", accessToken: a })) }));
