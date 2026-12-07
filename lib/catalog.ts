import "server-only";
import { cache } from "react";
import { sf, sfRaw, ApiError } from "./api";
import type { Category, Product, ProductCard, Rate, Shop } from "./types";
import { flattenCategories, sortCategories, type FlatCategory } from "./catalog-tree";
import { listingQuery } from "./catalog-query";
import { PAGE_SIZE, type Filters } from "./filters";

const REVALIDATE = 60;
const TAGS = { shop: ["shop"], catalog: ["catalog"], rates: ["rates"] };

export const getShop = cache(async (): Promise<Shop> => sf<Shop>("/shop", { revalidate: REVALIDATE, tags: TAGS.shop }));

export const getRates = cache(async (): Promise<Rate[]> => {
  try {
    return await sf<Rate[]>("/rates", { revalidate: REVALIDATE, tags: TAGS.rates });
  } catch {
    return [];
  }
});

/** Nested tree, top level in the admin order (the header, footer, home tiles and shop chips use it). */
export const getCategoryTree = cache(async (): Promise<Category[]> => {
  try {
    return sortCategories(await sf<Category[]>("/categories", { revalidate: REVALIDATE, tags: TAGS.catalog }));
  } catch {
    return [];
  }
});

export const getCategories = cache(async (): Promise<FlatCategory[]> => flattenCategories(await getCategoryTree()));

export interface KaratOption {
  value: number;
  count: number;
}

export const getKaratFacets = cache(async (categorySlug?: string): Promise<KaratOption[]> => {
  try {
    const defs = await sf<{ key: string; values?: { value: number; count: number }[] }[]>("/custom-fields", {
      query: { entityType: "product", counts: true, categorySlug },
      revalidate: REVALIDATE,
      tags: TAGS.catalog,
    });
    const k = defs.find((d) => d.key === "karat");
    return (k?.values || [])
      .filter((v) => typeof v.value === "number")
      .map((v) => ({ value: v.value, count: v.count }))
      .sort((a, b) => a.value - b.value);
  } catch {
    return [];
  }
});

export interface Range {
  min: number;
  max: number;
}
export interface ListingFacets {
  /** minor units, over the filtered set (live prices when the shop prices by rule) */
  priceRange: Range | null;
  /** grams */
  weightRange: Range | null;
}
export interface ListingResult {
  items: ProductCard[];
  total: number;
  page: number;
  pages: number;
  pageSize: number;
  facets: ListingFacets;
}

const range = (r: unknown): Range | null => {
  const x = r as { min?: number | null; max?: number | null } | undefined;
  return x && typeof x.min === "number" && typeof x.max === "number" ? { min: x.min, max: x.max } : null;
};

/** One page of the listing, straight from the backend. */
export const getListing = cache(async (categorySlug: string | undefined, f: Filters): Promise<ListingResult> => {
  const { data, meta } = await sfRaw<ProductCard[]>("/products", {
    query: listingQuery(categorySlug, f, { page: f.page, pageSize: PAGE_SIZE, facets: true }),
    revalidate: REVALIDATE,
    tags: TAGS.catalog,
  });
  const total = Number(meta.total ?? data.length);
  const facets = (meta.facets || {}) as { priceRange?: unknown; weightRange?: unknown };
  return { items: data, total, page: f.page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), pageSize: PAGE_SIZE, facets: { priceRange: range(facets.priceRange), weightRange: range(facets.weightRange) } };
});

/** Price and weight bounds of a whole category (or the shop), for the filter hints. Unfiltered, so they do not move while filtering. */
export const getBounds = cache(async (categorySlug?: string): Promise<ListingFacets> => {
  try {
    const { meta } = await sfRaw<ProductCard[]>("/products", { query: { categorySlug, pageSize: 1, facets: true }, revalidate: REVALIDATE, tags: TAGS.catalog });
    const f = (meta.facets || {}) as { priceRange?: unknown; weightRange?: unknown };
    return { priceRange: range(f.priceRange), weightRange: range(f.weightRange) };
  } catch {
    return { priceRange: null, weightRange: null };
  }
});

export const getProduct = cache(async (slug: string): Promise<Product | null> => {
  try {
    const p = await sf<Product>(`/products/${encodeURIComponent(slug)}`, { revalidate: REVALIDATE, tags: TAGS.catalog });
    return p;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
});

/**
 * Everything needed by sitemap / llms.txt: product cards of the whole shop. The first page tells the total, the rest are fetched 4 at a time
 * (5,000 products = 50 requests, not 50 in a row). Capped at 50,000 products, the sitemap protocol's per-file limit times a safe margin.
 */
export const getAllProducts = cache(async (): Promise<ProductCard[]> => {
  const SIZE = 100;
  const fetchPage = (page: number) => sfRaw<ProductCard[]>("/products", { query: { sort: "newest", page, pageSize: SIZE }, revalidate: REVALIDATE, tags: TAGS.catalog });
  const first = await fetchPage(1);
  const pagesTotal = Math.min(500, Math.ceil(Number(first.meta.total ?? first.data.length) / SIZE));
  const rest: ProductCard[][] = [];
  for (let from = 2; from <= pagesTotal; from += 4) {
    const batch = await Promise.all(Array.from({ length: Math.min(4, pagesTotal - from + 1) }, (_, k) => fetchPage(from + k).then((r) => r.data)));
    rest.push(...batch);
  }
  const out = new Map<string, ProductCard>();
  for (const p of [first.data, ...rest].flat()) if (!out.has(p.id)) out.set(p.id, p);
  return [...out.values()];
});

/** Full product records for the whole shop (llms.txt), fetched with limited concurrency. */
/** Full llms-full.txt lists at most this many products with their descriptions (one backend call each); llms.txt lists them all from the cards. */
export const LLMS_FULL_MAX = 1000;

export const getAllProductDetails = cache(async (): Promise<Product[]> => {
  const cards = (await getAllProducts()).slice(0, LLMS_FULL_MAX);
  const out: Product[] = [];
  let next = 0;
  const worker = async () => {
    while (next < cards.length) {
      const c = cards[next++];
      const p = await getProduct(c.slug).catch(() => null);
      if (p) out.push(p);
    }
  };
  await Promise.all(Array.from({ length: 12 }, worker));
  const order = new Map(cards.map((c, i) => [c.slug, i]));
  return out.sort((a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0));
});

/** Prices only change with the gold rate, so the latest rate update is the honest lastModified. */
export async function getLastModified(): Promise<string | undefined> {
  const rates = await getRates();
  const t = rates.map((r) => Date.parse(r.updatedAt)).filter(Number.isFinite);
  return t.length ? new Date(Math.max(...t)).toISOString() : undefined;
}
