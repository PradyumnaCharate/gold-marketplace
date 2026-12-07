import { route } from "@/lib/bff";
import { sfRaw } from "@/lib/api";

export const dynamic = "force-dynamic";

export const GET = route({}, async ({ req, authed }) => {
  const page = Math.min(500, Math.max(1, Number(req.nextUrl.searchParams.get("page")) || 1));
  const r = await authed((a) => sfRaw("/orders", { accessToken: a, query: { page, pageSize: 10 } }));
  return { data: { items: r.data, meta: r.meta } };
});
