import { route } from "@/lib/bff";
import { sf } from "@/lib/api";
import { registerSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

export const POST = route({ body: registerSchema }, async ({ body }) => ({ data: await sf("/auth/register", { method: "POST", body }) }));
