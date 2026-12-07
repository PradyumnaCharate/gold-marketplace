import { sfRaw } from "@/lib/api";
import { route } from "@/lib/bff";
import { proxied } from "@/lib/tryon-server";
import type { SavedPreview } from "@/lib/types";

export const dynamic = "force-dynamic";

export const GET = route({}, async ({ req, authed }) => {
  const page = Math.min(500, Math.max(1, Number(req.nextUrl.searchParams.get("page")) || 1));
  const r = await authed((a) => sfRaw<SavedPreview[]>("/tryon/saved", { accessToken: a, query: { page, pageSize: 12 } }));
  const items = r.data.map((s) => ({ id: s.id, productId: s.productId, product: s.product, bodyPart: s.bodyPart, createdAt: s.createdAt, imageUrl: proxied(s.imageUrl, "tryon"), thumbnailUrl: proxied(s.thumbnailUrl, "tryon") }));
  return { data: { items, meta: r.meta } };
});
