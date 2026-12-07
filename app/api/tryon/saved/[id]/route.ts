import { ApiError, sf } from "@/lib/api";
import { route } from "@/lib/bff";

export const dynamic = "force-dynamic";

export const DELETE = route({}, async ({ params, authed }) => {
  if (!/^[a-f\d]{24}$/i.test(params.id)) throw new ApiError(404, "NOT_FOUND", "Preview not found");
  await authed((a) => sf(`/tryon/saved/${params.id}`, { method: "DELETE", accessToken: a }));
  return { data: { ok: true } };
});
