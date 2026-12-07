import { z } from "zod";
import { sf } from "@/lib/api";
import { route } from "@/lib/bff";
import { proxied } from "@/lib/tryon-server";

export const dynamic = "force-dynamic";

const body = z.discriminatedUnion("type", [
  z.object({ type: z.literal("product"), slug: z.string().trim().min(1).max(200) }).strict(),
  z.object({ type: z.literal("preview"), savedId: z.string().regex(/^[a-f\d]{24}$/i) }).strict(),
]);

/** Short-lived image urls for the TV. They point at OUR site (proxy), never at the backend, and need no cookie or key. */
export const POST = route({ body }, async ({ body: b, authed }) => {
  const r = await authed((a) => sf<{ items: { url: string; title: string; caption: string }[]; expiresAt: string }>("/cast/sign", { method: "POST", body: b, accessToken: a }), false);
  const items = r.items.map((i) => ({ url: proxied(i.url, "cast"), title: i.title, caption: i.caption })).filter((i): i is { url: string; title: string; caption: string } => !!i.url);
  return { data: { items, expiresAt: r.expiresAt } };
});
