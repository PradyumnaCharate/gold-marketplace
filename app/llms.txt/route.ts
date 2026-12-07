import { getAllProducts, getCategories, getRates, getShop } from "@/lib/catalog";
import { features } from "@/lib/features";
import { getPages } from "@/lib/pages";
import { SITE_URL } from "@/lib/env";
import { buildLlms } from "@/lib/seo-docs";

import type { Product } from "@/lib/types";

/** The card has everything the short list prints (title, price, karat, weight, stock). */
const cardAsProduct = (c: Awaited<ReturnType<typeof getAllProducts>>[number]) => ({ ...c, price: c.fromPriceMinor } as unknown as Product);

export const revalidate = 300;

export async function GET() {
  const [shop, categories, products, rates, pages] = await Promise.all([getShop(), getCategories(), getAllProducts(), getRates(), getPages()]);
  const body = buildLlms({ shop, site: SITE_URL, categories, products: products.map(cardAsProduct), rates, pages, homeTry: features(shop.entitlements).homeTry, full: false });
  return new Response(body, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}
