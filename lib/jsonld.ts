import { minorToMajorString } from "./money";
import type { Product, ProductCard, Shop } from "./types";

type Json = Record<string, unknown>;

export function absUrl(site: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${site}${path.startsWith("/") ? path : `/${path}`}`;
}

export function organizationLd(shop: Pick<Shop, "name" | "logoUrl">, site: string): Json {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${site}/#organization`,
    name: shop.name,
    url: site,
    ...(shop.logoUrl ? { logo: shop.logoUrl } : {}),
  };
}

export function websiteLd(shop: Pick<Shop, "name">, site: string): Json {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${site}/#website`,
    name: shop.name,
    url: site,
    publisher: { "@id": `${site}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${site}/shop?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

export function breadcrumbLd(items: { name: string; path: string }[], site: string): Json {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: absUrl(site, it.path),
    })),
  };
}

export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function productDescription(p: Pick<Product, "title" | "description" | "descriptionHtml" | "customFields" | "weightGrams">): string {
  const text = p.description?.trim() || stripHtml(p.descriptionHtml || "");
  if (text) return text;
  const karat = typeof p.customFields?.karat === "number" ? `${p.customFields.karat}K ` : "";
  const w = p.weightGrams && p.weightGrams > 0 ? `, ${Number(p.weightGrams.toFixed(3))} g` : "";
  return `${p.title}: ${karat}BIS hallmarked gold jewellery${w}.`;
}

export function productLd(p: Product, shop: Pick<Shop, "name" | "logoUrl">, site: string): Json {
  const url = absUrl(site, `/p/${p.slug}`);
  const images = (p.images?.length ? p.images.map((i) => i.url) : p.imageUrl ? [p.imageUrl] : []).filter(Boolean);
  const karat = typeof p.customFields?.karat === "number" ? (p.customFields.karat as number) : null;
  const hasWeight = typeof p.weightGrams === "number" && p.weightGrams > 0;
  const seller = { "@type": "Organization", name: shop.name };
  const props: Json[] = [];
  if (karat !== null) props.push({ "@type": "PropertyValue", name: "Karat", value: karat, unitText: "K" });
  if (hasWeight) props.push({ "@type": "PropertyValue", name: "Weight", value: p.weightGrams, unitCode: "GRM", unitText: "g" });
  props.push({ "@type": "PropertyValue", name: "Hallmark", value: "BIS" });
  const ld: Json = {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${url}#product`,
    name: p.title,
    description: productDescription(p),
    url,
    sku: p.sku || p.id,
    brand: { "@type": "Brand", name: p.vendor || shop.name },
    material: "Gold",
    additionalProperty: props,
  };
  if (images.length) ld.image = images;
  if (p.category) ld.category = p.category.name;
  if (hasWeight) ld.weight = { "@type": "QuantitativeValue", value: p.weightGrams, unitCode: "GRM", unitText: "g" };
  if (typeof p.price === "number") {
    ld.offers = {
      "@type": "Offer",
      url,
      price: minorToMajorString(p.price),
      priceCurrency: p.currency || "INR",
      availability: p.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      sku: p.sku || p.id,
      seller,
    };
  }
  if (p.ratingCount && p.ratingCount > 0 && p.ratingAvg !== null) {
    ld.aggregateRating = { "@type": "AggregateRating", ratingValue: p.ratingAvg, reviewCount: p.ratingCount };
  }
  return ld;
}

export function itemListLd(cards: Pick<ProductCard, "title" | "slug">[], site: string, offset = 0): Json {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    numberOfItems: cards.length,
    itemListElement: cards.map((c, i) => ({
      "@type": "ListItem",
      position: offset + i + 1,
      url: absUrl(site, `/p/${c.slug}`),
      name: c.title,
    })),
  };
}

export function collectionPageLd(opts: { name: string; description?: string; path: string; cards: Pick<ProductCard, "title" | "slug">[]; site: string; offset?: number }): Json {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: opts.name,
    ...(opts.description ? { description: opts.description } : {}),
    url: absUrl(opts.site, opts.path),
    mainEntity: itemListLd(opts.cards, opts.site, opts.offset ?? 0),
  };
}

/** Safe for embedding in a <script type="application/ld+json"> tag. */
export function ldString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}
