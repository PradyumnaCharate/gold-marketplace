import { route } from "@/lib/bff";
import { sf } from "@/lib/api";
import { sessionOut } from "@/lib/auth-flow";
import { loginSchema } from "@/lib/schemas";
import type { SessionTokens } from "@/lib/session";

export const dynamic = "force-dynamic";

export const POST = route({ body: loginSchema }, async ({ req, body }) => sessionOut(req, await sf<SessionTokens>("/auth/login", { method: "POST", body })));
