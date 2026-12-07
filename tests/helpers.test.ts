import { describe, expect, it } from "vitest";
import { formatINR, formatRate, minorToMajorString } from "@/lib/money";
import { sanitizeTheme, DEFAULT_THEME_VARS } from "@/lib/theme";
import { activeFilterCount, appliedTags, filtersToParams, hasFilterParams, listingHref, parseFilters } from "@/lib/filters";
import { pageCount, rupeeBounds } from "@/lib/listing";
import { listingQuery } from "@/lib/catalog-query";
import { breadcrumbLd, collectionPageLd, ldString, organizationLd, productLd, websiteLd } from "@/lib/jsonld";
import { buildLlms, buildSitemapEntries, buildSitemapIndex, chunkEntries, deliverySentence } from "@/lib/seo-docs";
import { features } from "@/lib/features";
import type { Product, ProductCard } from "@/lib/types";

describe("money", () => {
  it("formats INR with Indian grouping", () => {
    expect(formatINR(10763000)).toBe("₹1,07,630");
    expect(formatINR(1076300)).toBe("₹10,763");
    expect(formatINR(0)).toBe("₹0");
    expect(formatINR(1044936)).toBe("₹10,449.36");
    expect(formatINR(-5000)).toBe("-₹50");
    expect(formatINR(null)).toBe("");
  });
  it("major strings and rates", () => {
    expect(minorToMajorString(1076300)).toBe("10763");
    expect(minorToMajorString(1044936)).toBe("10449.36");
    expect(minorToMajorString(1044905)).toBe("10449.05");
    expect(formatRate(12399.6)).toBe("₹12,400");
  });
});

describe("theme sanitiser", () => {
  it("accepts valid values", () => {
    const v = sanitizeTheme({ primary: "#0a0", accent: "#B8892B", background: "#FBFAF6CC", radius: "0.5rem" });
    expect(v["--green"]).toBe("#0a0");
    expect(v["--gold"]).toBe("#B8892B");
    expect(v["--ivory"]).toBe("#FBFAF6CC");
    expect(v["--radius"]).toBe("0.5rem");
  });
  it("falls back on bad values", () => {
    const v = sanitizeTheme({ primary: "red", accent: "url(javascript:1)", foreground: "#12", muted: "#12345", border: "}body{", radius: "12em" });
    expect(v["--green"]).toBe(DEFAULT_THEME_VARS["--green"]);
    expect(v["--gold"]).toBe(DEFAULT_THEME_VARS["--gold"]);
    expect(v["--ink"]).toBe(DEFAULT_THEME_VARS["--ink"]);
    expect(v["--muted"]).toBe(DEFAULT_THEME_VARS["--muted"]);
    expect(v["--line"]).toBe(DEFAULT_THEME_VARS["--line"]);
    expect(v["--radius"]).toBe("12px");
  });
  it("handles missing theme", () => {
    expect(sanitizeTheme(null)).toEqual(DEFAULT_THEME_VARS);
  });
});

describe("filters <-> URL", () => {
  it("parses and round-trips", () => {
    const f = parseFilters({ karat: "22,18", minPrice: "10000", maxPrice: "50000", minWeight: "1.5", maxWeight: "4", sort: "price_asc", page: "3", q: " chain " });
    expect(f).toMatchObject({ karat: [18, 22], minPrice: 10000, maxPrice: 50000, minWeight: 1.5, maxWeight: 4, sort: "price_asc", page: 3, q: "chain" });
    const again = parseFilters(filtersToParams(f));
    expect(again).toEqual(f);
  });
  it("ignores junk and swaps inverted ranges", () => {
    const f = parseFilters({ karat: "abc,99", minPrice: "-5", maxPrice: "x", sort: "evil", page: "0", minWeight: "9", maxWeight: "2" });
    expect(f.karat).toEqual([]);
    expect(f.minPrice).toBeUndefined();
    expect(f.sort).toBe("newest");
    expect(f.page).toBe(1);
    expect([f.minWeight, f.maxWeight]).toEqual([2, 9]);
  });
  it("omits defaults and detects filters", () => {
    const f = parseFilters({});
    expect(filtersToParams(f).toString()).toBe("");
    expect(hasFilterParams(f)).toBe(false);
    expect(hasFilterParams(parseFilters({ page: "2" }))).toBe(false);
    expect(hasFilterParams(parseFilters({ sort: "title" }))).toBe(true);
    expect(activeFilterCount(parseFilters({ karat: "22", q: "a" }))).toBe(2);
    expect(listingHref("/shop", parseFilters({ page: "2", karat: "22" }))).toBe("/shop?karat=22&page=2");
  });
  it("applied tags remove themselves", () => {
    const f = parseFilters({ karat: "22", minPrice: "100", maxWeight: "5" });
    const tags = appliedTags(f, (r) => `₹${r}`);
    expect(tags.map((t) => t.label)).toEqual(["22K", "From ₹100", "Up to 5 g"]);
    expect(hasFilterParams(tags[0].next)).toBe(true);
    expect(tags[0].next.karat).toEqual([]);
  });
});

const card = (slug: string, price: number | null): ProductCard => ({ id: slug, title: slug, slug, imageUrl: null, currency: "INR", fromPriceMinor: price, compareAtFromMinor: null, inStock: true, hasVariants: false, isDynamic: true, ratingAvg: null, ratingCount: null });

describe("listing (backend sort, price and paging)", () => {
  it("turns filters into backend query params, rupees to minor units", () => {
    const f = parseFilters({ sort: "price_desc", minPrice: "1500", maxPrice: "2500", karat: "22,18", minWeight: "2", q: "ring", page: "3" });
    expect(listingQuery("rings", f)).toEqual({ categorySlug: "rings", q: "ring", minWeight: 2, maxWeight: undefined, minPrice: 150000, maxPrice: 250000, sort: "price_desc", "cf.karat": "18,22" });
  });
  it("leaves price and karat out when not set", () => {
    const q = listingQuery(undefined, parseFilters({}), { page: 1 });
    expect(q.minPrice).toBeUndefined();
    expect(q.sort).toBe("newest");
    expect("cf.karat" in q).toBe(false);
  });
  it("counts pages and rounds bounds outwards", () => {
    expect([pageCount(0), pageCount(24), pageCount(25), pageCount(49)]).toEqual([1, 1, 2, 3]);
    expect(rupeeBounds({ min: 3037250, max: 48875001 })).toEqual({ min: 30372, max: 488751 });
    expect(rupeeBounds(null)).toBeNull();
  });
});

const product: Product = {
  id: "1", title: "Batan Tops 7", slug: "batan-tops-7", description: "", descriptionHtml: "", tags: [], seo: {}, category: { id: "c", name: "Batan Tops", slug: "batan-tops" },
  currency: "INR", hasVariants: false, customFields: { karat: 22 }, imageUrl: "https://x/y.jpg", images: [{ url: "https://x/y.jpg" }], ratingAvg: null, ratingCount: null,
  pairsWith: [], inStock: true, variantId: "v1", price: 1076300, compareAtPrice: null, sku: null, weightGrams: 0.92, fromPriceMinor: 1076300, isDynamic: true, priceBreakdown: [],
};
const shop = { name: "Shop", logoUrl: "https://x/logo.jpg" };

describe("json-ld", () => {
  it("builds a product with offer, weight and hallmark", () => {
    const ld = productLd(product, shop, "https://s.test") as Record<string, any>;
    expect(ld["@type"]).toBe("Product");
    expect(ld.offers).toMatchObject({ "@type": "Offer", price: "10763", priceCurrency: "INR", availability: "https://schema.org/InStock", url: "https://s.test/p/batan-tops-7", itemCondition: "https://schema.org/NewCondition" });
    expect(ld.offers.seller.name).toBe("Shop");
    expect(ld.material).toBe("Gold");
    expect(ld.weight).toMatchObject({ "@type": "QuantitativeValue", value: 0.92, unitCode: "GRM" });
    expect(ld.additionalProperty.map((x: any) => x.name)).toEqual(["Karat", "Weight", "Hallmark"]);
    expect(ld.image).toEqual(["https://x/y.jpg"]);
    expect(ld.aggregateRating).toBeUndefined();
  });
  it("adds rating only with reviews, out of stock, no price, no weight", () => {
    const r = productLd({ ...product, ratingCount: 3, ratingAvg: 4.5, inStock: false }, shop, "https://s.test") as Record<string, any>;
    expect(r.aggregateRating).toMatchObject({ ratingValue: 4.5, reviewCount: 3 });
    expect(r.offers.availability).toBe("https://schema.org/OutOfStock");
    const n = productLd({ ...product, price: null, weightGrams: 0 }, shop, "https://s.test") as Record<string, any>;
    expect(n.offers).toBeUndefined();
    expect(n.weight).toBeUndefined();
  });
  it("org, website, breadcrumbs, collection", () => {
    expect((organizationLd(shop, "https://s.test") as any).logo).toBe("https://x/logo.jpg");
    const w = websiteLd(shop, "https://s.test") as any;
    expect(w.potentialAction.target.urlTemplate).toBe("https://s.test/shop?q={search_term_string}");
    const b = breadcrumbLd([{ name: "Home", path: "/" }, { name: "X", path: "/c/x" }], "https://s.test") as any;
    expect(b.itemListElement[1]).toMatchObject({ position: 2, item: "https://s.test/c/x" });
    const c = collectionPageLd({ name: "X", path: "/c/x", cards: [card("a", 1)], site: "https://s.test" }) as any;
    expect(c["@type"]).toBe("CollectionPage");
    expect(c.mainEntity["@type"]).toBe("ItemList");
  });
  it("escapes script-breaking characters", () => {
    expect(ldString({ a: "</script><b>&" })).not.toMatch(/[<>&]/);
  });
});

describe("sitemap and llms builders", () => {
  it("chunks at 1000 and builds the index", () => {
    const products = Array.from({ length: 2500 }, (_, i) => ({ slug: `p${i}` }));
    const entries = buildSitemapEntries({ site: "https://s.test", categories: [{ slug: "c" }], products });
    expect(entries.length).toBe(2503);
    const chunks = chunkEntries(entries);
    expect(chunks.map((c) => c.length)).toEqual([1000, 1000, 503]);
    expect(entries[0].url).toBe("https://s.test/");
    const xml = buildSitemapIndex("https://s.test", 3);
    expect(xml.match(/<sitemap>/g)?.length).toBe(3);
    expect(xml).toContain("https://s.test/sitemap/2.xml");
    expect(chunkEntries([])).toEqual([[]]);
  });
  it("llms.txt content", () => {
    const input = { shop: { name: "Shop", currency: "INR", deliveryAreas: [{ country: "IN", cities: ["Pune"] }] }, site: "https://s.test", categories: [{ name: "Chain", slug: "chain" }], products: [{ ...product, description: "Nice top" }], rates: [{ key: "gold_22k", label: "22K", unit: "", value: 11358, updatedAt: "", stale: false }] };
    const short = buildLlms(input);
    expect(short).toContain("# Shop");
    expect(short).toContain("We currently deliver only in Pune.");
    expect(short).toContain("[Chain](https://s.test/c/chain)");
    expect(short).toContain("[Batan Tops 7](https://s.test/p/batan-tops-7): ₹10,763, 22K, 0.92 g");
    expect(short).toContain("22K ₹11,358/g");
    expect(short).not.toContain("Nice top");
    expect(buildLlms({ ...input, full: true })).toContain("Nice top");
    expect(deliverySentence([{ country: "IN", cities: ["Pune", "Mumbai", "Thane"] }])).toBe("We currently deliver only in Pune, Mumbai and Thane.");
  });
});

describe("features", () => {
  it("later modules are off unless reported", () => {
    const f = features({ wishlist: true });
    expect(f).toMatchObject({ wishlist: true, tryOn: false, cast: false, homeTry: false, contentPages: false, reviews: false });
    expect(features({ tryOn: true }).tryOn).toBe(true);
    expect(features(undefined).wishlist).toBe(false);
  });
});
