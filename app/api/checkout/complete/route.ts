import { route } from "@/lib/bff";
import { clearCartCookies } from "@/lib/cart-server";

export const dynamic = "force-dynamic";

/** The browser tells us a gateway payment finished (the webhook is what confirms it): the shopper's cart cookies are dropped. */
export const POST = route({}, async () => ({ data: { ok: true }, cookies: clearCartCookies }));
