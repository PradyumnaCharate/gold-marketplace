import { getAllProductDetails, getAllProducts, LLMS_FULL_MAX, getCategories, getRates, getShop } from "@/lib/catalog";
import { features } from "@/lib/features";
import { getPages } from "@/lib/pages";
import { SITE_URL } from "@/lib/env";
import { buildLlms } from "@/lib/seo-docs";

export const revalidate = 300;

export async function GET() {
  const [shop, categories, products, rates, pages] = await Promise.all([getShop(), getCategories(), getAllProductDetails(), getRates(), getPages()]);
  const body = buildLlms({ shop, site: SITE_URL, categories, products, rates, pages, homeTry: features(shop.entitlements).homeTry, full: true });
  const total = (await getAllProducts()).length;
  const note = total > LLMS_FULL_MAX ? `\n> This file describes the ${LLMS_FULL_MAX} newest of ${total} products. ${SITE_URL}/llms.txt lists all of them.\n` : "";
  return new Response(body + note, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}
