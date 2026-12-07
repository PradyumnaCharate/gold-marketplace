import { route } from "@/lib/bff";
import { sf } from "@/lib/api";
import { resetSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

export const POST = route({ body: resetSchema }, async ({ body }) => ({ data: await sf("/auth/reset-password", { method: "POST", body }) }));
