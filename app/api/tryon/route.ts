import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, sf } from "@/lib/api";
import { route } from "@/lib/bff";
import { rememberTryon, tryonSession, tryonToken } from "@/lib/tryon-server";

export const dynamic = "force-dynamic";

const MAX_BYTES = 6 * 1024 * 1024;
const fields = z.object({
  productId: z.string().regex(/^[a-f\d]{24}$/i),
  bodyPart: z.enum(["ear", "neck", "hand"]),
  consent: z.literal("true"),
  keepPhoto: z.enum(["true", "false"]).default("false"),
  reuseJobId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

interface Created {
  jobId: string;
  token: string;
  status: string;
  cacheHit: boolean;
  remaining: number;
  limit: number;
  resetsAt: string;
  sessionId?: string;
}

/** Start an AI preview. The photo is forwarded as-is (the backend re-encodes it and strips EXIF/GPS); the job token and the guest session id stay in httpOnly cookies. */
export const POST = route({}, async ({ req, authed }) => {
  const incoming = await req.formData().catch(() => null);
  if (!incoming) throw new ApiError(400, "VALIDATION_ERROR", "Please check the form.");
  const parsed = fields.safeParse({
    productId: incoming.get("productId"),
    bodyPart: incoming.get("bodyPart"),
    consent: incoming.get("consent") ?? undefined,
    keepPhoto: incoming.get("keepPhoto") ?? undefined,
    reuseJobId: incoming.get("reuseJobId") || undefined,
  });
  if (!parsed.success) {
    const consent = parsed.error.issues.some((i) => i.path[0] === "consent");
    throw new ApiError(consent ? 422 : 400, consent ? "CONSENT_REQUIRED" : "VALIDATION_ERROR", consent ? "Please agree to the photo notice to continue." : "Please check the form.");
  }
  const f = parsed.data;
  const photo = incoming.get("photo");
  const form = new FormData();
  if (photo instanceof File && photo.size > 0) {
    if (photo.size > MAX_BYTES) throw new ApiError(413, "PHOTO_TOO_LARGE", "That photo is too large. Please use one under 6 MB.");
    form.set("photo", photo, "photo.jpg");
  } else if (!f.reuseJobId) throw new ApiError(400, "VALIDATION_ERROR", "Please add a photo.");
  form.set("productId", f.productId);
  form.set("bodyPart", f.bodyPart);
  form.set("consent", "true");
  form.set("keepPhoto", f.keepPhoto);
  if (f.reuseJobId) form.set("reuseJobId", f.reuseJobId);
  const created = await authed((a) => sf<Created>("/tryon", { method: "POST", form, accessToken: a, tryonSession: tryonSession(req), tryonToken: f.reuseJobId ? tryonToken(req, f.reuseJobId) : undefined }), false);
  const { token, sessionId, ...data } = created;
  return { data, status: 201, cookies: (res: NextResponse) => rememberTryon(req, res, { sessionId, jobId: created.jobId, token }) };
});
