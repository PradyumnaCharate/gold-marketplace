import { ApiError, sf } from "@/lib/api";
import { route } from "@/lib/bff";
import { proxied, tryonSession, tryonToken } from "@/lib/tryon-server";
import type { TryOnJobView } from "@/lib/types";

export const dynamic = "force-dynamic";

const ID = /^[a-f\d]{24}$/i;
const check = (id: string) => {
  if (!ID.test(id)) throw new ApiError(404, "NOT_FOUND", "Preview not found");
  return id;
};

/** Poll a job. The backend's signed result url becomes a same-origin proxy url. */
export const GET = route({}, async ({ req, params, authed }) => {
  const id = check(params.jobId);
  const job = await authed((a) => sf<TryOnJobView & { resultUrl: string | null }>(`/tryon/${id}`, { accessToken: a, tryonToken: tryonToken(req, id), tryonSession: tryonSession(req) }), false);
  return { data: { jobId: job.jobId, status: job.status, reason: job.reason, bodyPart: job.bodyPart, resultUrl: proxied(job.resultUrl, "tryon"), remaining: job.remaining } };
});

/** Delete the photo and the result now (cancels a running job). */
export const DELETE = route({}, async ({ req, params, authed }) => {
  const id = check(params.jobId);
  await authed((a) => sf(`/tryon/${id}`, { method: "DELETE", accessToken: a, tryonToken: tryonToken(req, id) }), false);
  return { data: { ok: true } };
});
