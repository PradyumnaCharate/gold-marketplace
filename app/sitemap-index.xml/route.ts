import { getAllProducts, getCategories, getLastModified, getShop } from "@/lib/catalog";
import { features } from "@/lib/features";
import { getPages } from "@/lib/pages";
import { SITE_URL } from "@/lib/env";
import { buildSitemapEntries, buildSitemapIndex, chunkEntries } from "@/lib/seo-docs";

export const revalidate = 300;

export async function GET() {
  const [categories, products, lastModified, pages, shop] = await Promise.all([getCategories(), getAllProducts(), getLastModified(), getPages(), getShop()]);
  const n = chunkEntries(buildSitemapEntries({ site: SITE_URL, categories, products, pages, homeTry: features(shop.entitlements).homeTry, lastModified })).length;
  return new Response(buildSitemapIndex(SITE_URL, n, lastModified), { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
