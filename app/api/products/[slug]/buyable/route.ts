import { ApiError } from "@/lib/api";
import { getProduct } from "@/lib/catalog";
import { route } from "@/lib/bff";

export const dynamic = "force-dynamic";

/** What "add to cart" needs for a piece shown elsewhere (saved previews): the variant to add, or a hint to open the product page. */
export const GET = route({}, async ({ params }) => {
  if (!/^[a-z0-9][a-z0-9-]{0,199}$/.test(params.slug)) throw new ApiError(404, "NOT_FOUND", "Piece not found");
  const p = await getProduct(params.slug);
  if (!p) throw new ApiError(404, "NOT_FOUND", "Piece not found");
  const simple = !p.hasVariants && !!p.variantId && p.price !== null && p.inStock;
  return { data: { variantId: simple ? p.variantId : null, inStock: p.inStock, needsChoice: p.hasVariants } };
});
