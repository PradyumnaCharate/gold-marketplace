import { route } from "@/lib/bff";
import { sf } from "@/lib/api";
import { sessionOut } from "@/lib/auth-flow";
import { googleSchema } from "@/lib/schemas";
import type { SessionTokens } from "@/lib/session";

export const dynamic = "force-dynamic";

/** The Google ID token is verified by the backend (audience = the shop's client id). Only the resulting session is stored, in httpOnly cookies. */
export const POST = route({ body: googleSchema }, async ({ req, body }) => sessionOut(req, await sf<SessionTokens>("/auth/google", { method: "POST", body })));
