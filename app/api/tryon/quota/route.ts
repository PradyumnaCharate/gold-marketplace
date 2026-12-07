import { NextResponse } from "next/server";
import { route } from "@/lib/bff";
import { sf } from "@/lib/api";
import { rememberTryon, tryonSession } from "@/lib/tryon-server";
import type { TryOnQuota } from "@/lib/types";

export const dynamic = "force-dynamic";

export const GET = route({}, async ({ req, authed }) => {
  const q = await authed((a) => sf<TryOnQuota & { sessionId?: string }>("/tryon/quota", { accessToken: a, tryonSession: tryonSession(req) }), false);
  const { sessionId, ...data } = q;
  return { data, cookies: (res: NextResponse) => rememberTryon(req, res, { sessionId }) };
});
