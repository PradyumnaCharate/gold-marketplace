import { z } from "zod";
import { ApiError, sf } from "@/lib/api";
import { route } from "@/lib/bff";
import { proxied, tryonToken } from "@/lib/tryon-server";
import type { SavedPreview } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Keep a finished preview in the signed-in customer's account (login required). */
export const POST = route({ body: z.object({ saveConsent: z.literal(true) }).strict() }, async ({ req, params, authed }) => {
  const id = params.jobId;
  if (!/^[a-f\d]{24}$/i.test(id)) throw new ApiError(404, "NOT_FOUND", "Preview not found");
  const s = await authed((a) => sf<SavedPreview>(`/tryon/${id}/save`, { method: "POST", body: { saveConsent: true }, accessToken: a, tryonToken: tryonToken(req, id) }));
  return { data: { id: s.id, imageUrl: proxied(s.imageUrl, "tryon"), thumbnailUrl: proxied(s.thumbnailUrl, "tryon"), bodyPart: s.bodyPart, createdAt: s.createdAt, product: s.product } };
});
