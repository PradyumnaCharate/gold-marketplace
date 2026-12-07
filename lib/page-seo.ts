import type { Metadata } from "next";
import type { PageDoc, PageImage, PageSeo } from "./types";

type Json = Record<string, unknown>;

const abs = (site: string, path: string) => (/^https?:\/\//i.test(path) ? path : `${site}${path.startsWith("/") ? path : `/${path}`}`);

/** "index,follow" / "noindex, nofollow, max-snippet:-1" to Next robots. Only the directives the backend produces are read. */
export function robotsOf(seo: Pick<PageSeo, "robots" | "noindex">): NonNullable<Metadata["robots"]> {
  const parts = String(seo.robots || "").toLowerCase().split(",").map((x) => x.trim());
  const has = (d: string) => parts.includes(d);
  const out: Record<string, unknown> = { index: seo.noindex ? false : !has("noindex"), follow: !has("nofollow") };
  if (has("noarchive")) out.noarchive = true;
  if (has("nosnippet")) out.nosnippet = true;
  if (has("noimageindex")) out.noimageindex = true;
  return out as NonNullable<Metadata["robots"]>;
}

const imageOf = (i: PageImage | null | undefined) => (i?.url ? [{ url: i.url, alt: i.alt || undefined, width: i.width, height: i.height }] : undefined);

/** Next metadata for a content page, from the backend's resolved SEO block. */
export function pageMetadata(page: PageDoc, site: string, shopName: string): Metadata {
  const seo = page.seo;
  const canonical = seo.canonical || abs(site, page.path);
  const title = shopName && !seo.title.toLowerCase().includes(shopName.toLowerCase()) ? `${seo.title} | ${shopName}` : seo.title;
  const ogType = seo.og.type === "article" ? "article" : "website";
  return {
    title: { absolute: title },
    description: seo.description || undefined,
    keywords: seo.keywords?.length ? seo.keywords : undefined,
    alternates: { canonical },
    robots: robotsOf(seo),
    openGraph: { type: ogType, title: seo.og.title, description: seo.og.description || undefined, url: seo.og.url || canonical, siteName: seo.og.siteName || shopName || undefined, images: imageOf(seo.og.image) },
    twitter: {
      card: seo.twitter.card === "summary" ? "summary" : "summary_large_image",
      title: seo.twitter.title,
      description: seo.twitter.description || undefined,
      images: seo.twitter.image?.url ? [seo.twitter.image.url] : undefined,
    },
  };
}

/**
 * The backend builds JSON-LD from the shop's `storefrontOrigin`; while that is unset it has no urls. Fill them from our own site url:
 * the page url on the main entity, the item url on breadcrumb entries. Nothing else is touched (custom JSON-LD stays as written).
 */
export function pageJsonLd(page: PageDoc, site: string): Json[] {
  const url = page.seo.canonical || abs(site, page.path);
  return (page.seo.jsonLd || []).map((node, idx) => {
    if (!node || typeof node !== "object") return node;
    if (node["@type"] === "BreadcrumbList" && Array.isArray(node.itemListElement)) {
      return {
        ...node,
        itemListElement: node.itemListElement.map((it: Json, i: number) => (it && typeof it === "object" && !it.item && page.breadcrumbs[i] ? { ...it, item: abs(site, page.breadcrumbs[i].path) } : it)),
      };
    }
    const isMain = idx === 0 && typeof node["@type"] === "string" && !node.url;
    return isMain ? { ...node, url } : node;
  });
}
