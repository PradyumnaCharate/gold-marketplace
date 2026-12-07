export const DEFAULT_SORT = "newest";
export const SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "title", label: "Name: A to Z" },
] as const;
export type SortKey = (typeof SORTS)[number]["value"];

export const PAGE_SIZE = 24;

export interface Filters {
  q: string;
  karat: number[];
  /** rupees */
  minPrice?: number;
  maxPrice?: number;
  /** grams */
  minWeight?: number;
  maxWeight?: number;
  sort: SortKey;
  page: number;
}

export type RawParams = Record<string, string | string[] | undefined> | URLSearchParams;

function get(sp: RawParams, key: string): string | undefined {
  if (sp instanceof URLSearchParams) return sp.get(key) ?? undefined;
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
}

function num(v: string | undefined, { int = false, min = 0, max = 1e9 } = {}): number | undefined {
  if (v === undefined || v.trim() === "") return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return undefined;
  return int ? Math.floor(n) : n;
}

export function parseFilters(sp: RawParams): Filters {
  const sortRaw = get(sp, "sort");
  const sort = (SORTS.some((s) => s.value === sortRaw) ? sortRaw : DEFAULT_SORT) as SortKey;
  const karat = (get(sp, "karat") || "")
    .split(",")
    .map((x) => Number(x))
    .filter((n, i, a) => Number.isInteger(n) && n >= 1 && n <= 24 && a.indexOf(n) === i)
    .sort((a, b) => a - b);
  let minPrice = num(get(sp, "minPrice"), { int: true });
  let maxPrice = num(get(sp, "maxPrice"), { int: true });
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) [minPrice, maxPrice] = [maxPrice, minPrice];
  let minWeight = num(get(sp, "minWeight"), { max: 10000 });
  let maxWeight = num(get(sp, "maxWeight"), { max: 10000 });
  if (minWeight !== undefined && maxWeight !== undefined && minWeight > maxWeight) [minWeight, maxWeight] = [maxWeight, minWeight];
  return {
    q: (get(sp, "q") || "").trim().slice(0, 100),
    karat,
    minPrice,
    maxPrice,
    minWeight,
    maxWeight,
    sort,
    page: num(get(sp, "page"), { int: true, min: 1, max: 10000 }) ?? 1,
  };
}

/** Filters to URL params. Defaults are omitted; page is included only when > 1 and `withPage`. */
export function filtersToParams(f: Filters, withPage = true): URLSearchParams {
  const sp = new URLSearchParams();
  if (f.q) sp.set("q", f.q);
  if (f.karat.length) sp.set("karat", f.karat.join(","));
  if (f.minPrice !== undefined) sp.set("minPrice", String(f.minPrice));
  if (f.maxPrice !== undefined) sp.set("maxPrice", String(f.maxPrice));
  if (f.minWeight !== undefined) sp.set("minWeight", String(f.minWeight));
  if (f.maxWeight !== undefined) sp.set("maxWeight", String(f.maxWeight));
  if (f.sort !== DEFAULT_SORT) sp.set("sort", f.sort);
  if (withPage && f.page > 1) sp.set("page", String(f.page));
  return sp;
}

/** True when the URL carries anything that changes the result set or order (page excluded). */
export function hasFilterParams(f: Filters): boolean {
  return filtersToParams(f, false).toString() !== "";
}

export function activeFilterCount(f: Filters): number {
  return filtersToParams(f, false).size;
}

export interface AppliedTag {
  id: string;
  label: string;
  /** the filters after removing this tag */
  next: Filters;
}

export function appliedTags(f: Filters, fmtPrice: (rupees: number) => string): AppliedTag[] {
  const tags: AppliedTag[] = [];
  const base = { ...f, page: 1 };
  if (f.q) tags.push({ id: "q", label: `Search: ${f.q}`, next: { ...base, q: "" } });
  for (const k of f.karat) tags.push({ id: `karat-${k}`, label: `${k}K`, next: { ...base, karat: f.karat.filter((x) => x !== k) } });
  if (f.minPrice !== undefined || f.maxPrice !== undefined) {
    const label =
      f.minPrice !== undefined && f.maxPrice !== undefined
        ? `${fmtPrice(f.minPrice)} to ${fmtPrice(f.maxPrice)}`
        : f.minPrice !== undefined
          ? `From ${fmtPrice(f.minPrice)}`
          : `Up to ${fmtPrice(f.maxPrice!)}`;
    tags.push({ id: "price", label, next: { ...base, minPrice: undefined, maxPrice: undefined } });
  }
  if (f.minWeight !== undefined || f.maxWeight !== undefined) {
    const label =
      f.minWeight !== undefined && f.maxWeight !== undefined
        ? `${f.minWeight} to ${f.maxWeight} g`
        : f.minWeight !== undefined
          ? `From ${f.minWeight} g`
          : `Up to ${f.maxWeight} g`;
    tags.push({ id: "weight", label, next: { ...base, minWeight: undefined, maxWeight: undefined } });
  }
  return tags;
}

export function listingHref(basePath: string, f: Filters, withPage = true): string {
  const qs = filtersToParams(f, withPage).toString();
  return qs ? `${basePath}?${qs}` : basePath;
}
