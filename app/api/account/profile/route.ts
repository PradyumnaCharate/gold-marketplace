import { route } from "@/lib/bff";
import { sf } from "@/lib/api";
import { profileSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

export const PATCH = route({ body: profileSchema }, async ({ body, authed }) => ({ data: await authed((a) => sf("/auth/me", { method: "PATCH", accessToken: a, body })) }));
