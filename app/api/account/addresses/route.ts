import { route } from "@/lib/bff";
import { sf } from "@/lib/api";
import { addressSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

export const GET = route({}, async ({ authed }) => ({ data: await authed((a) => sf("/addresses", { accessToken: a })) }));

export const POST = route({ body: addressSchema }, async ({ body, authed }) => ({
  data: await authed((a) => sf("/addresses", { method: "POST", accessToken: a, body: { ...body, country: "IN" } })),
}));
