import type { Filters } from "./filters";

/** Backend query for a listing: sort, price (rupees to minor units), weight, karat and paging are all done by the backend. */
export function listingQuery(categorySlug: string | undefined, f: Filters, extra: Record<string, string | number | boolean> = {}) {
  return {
    categorySlug,
    q: f.q || undefined,
    minWeight: f.minWeight,
    maxWeight: f.maxWeight,
    minPrice: f.minPrice !== undefined ? f.minPrice * 100 : undefined,
    maxPrice: f.maxPrice !== undefined ? f.maxPrice * 100 : undefined,
    sort: f.sort,
    ...(f.karat.length ? { "cf.karat": f.karat.join(",") } : {}),
    ...extra,
  };
}
