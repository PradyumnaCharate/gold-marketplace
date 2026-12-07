import { z } from "zod";
import { route } from "@/lib/bff";
import { ApiError, sf } from "@/lib/api";
import { getProduct } from "@/lib/catalog";

export const dynamic = "force-dynamic";

const oid = z.string().regex(/^[a-f\d]{24}$/i);
const body = z.union([z.object({ variantId: oid }).strict(), z.object({ slug: z.string().trim().min(1).max(120) }).strict()]);

/** Cards only know the product, so a slug is resolved to its (first) variant here. */
export const POST = route({ body }, async ({ body: b, authed }) => {
  let variantId: string | undefined;
  if ("variantId" in b) variantId = b.variantId;
  else {
    const p = await getProduct(b.slug);
    variantId = p?.variantId || p?.variants?.find((v) => v.id || v.variantId)?.id || p?.variants?.[0]?.variantId;
  }
  if (!variantId) throw new ApiError(404, "NOT_FOUND", "Product not found");
  const vid = variantId;
  return { data: await authed((a) => sf("/wishlist/items", { method: "POST", accessToken: a, body: { variantId: vid } })) };
});
