import { route } from "@/lib/bff";
import { sf } from "@/lib/api";

export const dynamic = "force-dynamic";

export const GET = route({}, async ({ authed }) => ({ data: await authed((a) => sf("/wishlist", { accessToken: a })) }));
