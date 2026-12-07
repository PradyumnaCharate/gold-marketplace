import { route } from "@/lib/bff";
import { sf } from "@/lib/api";
import { emailOnlySchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

export const POST = route({ body: emailOnlySchema }, async ({ body }) => ({ data: await sf("/auth/forgot-password", { method: "POST", body }) }));
