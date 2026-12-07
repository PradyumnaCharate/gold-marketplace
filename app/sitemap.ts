import type { MetadataRoute } from "next";
import { getAllProducts, getCategories, getLastModified, getShop } from "@/lib/catalog";
import { features } from "@/lib/features";
import { getPages } from "@/lib/pages";
import { SITE_URL } from "@/lib/env";
import { buildSitemapEntries, chunkEntries } from "@/lib/seo-docs";

export const revalidate = 300;

async function chunks() {
  const [categories, products, lastModified, pages, shop] = await Promise.all([getCategories(), getAllProducts(), getLastModified(), getPages(), getShop()]);
  return chunkEntries(buildSitemapEntries({ site: SITE_URL, categories, products, pages, homeTry: features(shop.entitlements).homeTry, lastModified }));
}

export async function generateSitemaps() {
  return (await chunks()).map((_, id) => ({ id }));
}

export default async function sitemap(props: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const id = Number(await props.id);
  const all = await chunks();
  return (all[id] ?? []).map((e) => ({ url: e.url, lastModified: e.lastModified, changeFrequency: e.changeFrequency, priority: e.priority }));
}
