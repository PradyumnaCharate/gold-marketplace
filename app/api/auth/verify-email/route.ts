import { route } from "@/lib/bff";
import { sf } from "@/lib/api";
import { sessionOut } from "@/lib/auth-flow";
import { verifySchema } from "@/lib/schemas";
import type { SessionTokens } from "@/lib/session";

export const dynamic = "force-dynamic";

export const POST = route({ body: verifySchema }, async ({ req, body }) => sessionOut(req, await sf<SessionTokens>("/auth/verify-email", { method: "POST", body })));
