import { formatINR, formatRate } from "./money";
import { stripHtml } from "./jsonld";
import type { Category, PageSummary, Product, Rate, Shop } from "./types";

export const SITEMAP_CHUNK = 1000;

export interface SitemapEntry {
  url: string;
  lastModified?: string;
  changeFrequency?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: number;
}

/** Full ordered URL list: home, shop, categories, then products. */
const FREQ = new Set(["always", "hourly", "daily", "weekly", "monthly", "yearly", "never"]);

/** Content pages that belong in the sitemap: asked for by the page's SEO settings and not noindex. */
export function sitemapPages(pages: PageSummary[]): PageSummary[] {
  return pages.filter((p) => p.sitemap?.include !== false && !p.noindex);
}

export function buildSitemapEntries(args: { site: string; categories: { slug: string }[]; products: { slug: string }[]; pages?: PageSummary[]; homeTry?: boolean; lastModified?: string }): SitemapEntry[] {
  const { site, categories, products, lastModified, pages = [], homeTry = false } = args;
  return [
    { url: `${site}/`, lastModified, changeFrequency: "daily", priority: 1 },
    { url: `${site}/shop`, lastModified, changeFrequency: "daily", priority: 0.9 },
    ...categories.map((c): SitemapEntry => ({ url: `${site}/c/${c.slug}`, lastModified, changeFrequency: "daily", priority: 0.8 })),
    ...products.map((p): SitemapEntry => ({ url: `${site}/p/${p.slug}`, lastModified, changeFrequency: "daily", priority: 0.7 })),
    ...(homeTry ? [{ url: `${site}/try-at-home`, lastModified, changeFrequency: "weekly", priority: 0.6 } as SitemapEntry] : []),
    ...sitemapPages(pages).map(
      (p): SitemapEntry => ({
        url: `${site}${p.path}`,
        lastModified: p.updatedAt,
        changeFrequency: (FREQ.has(p.sitemap?.changefreq) ? p.sitemap.changefreq : "monthly") as SitemapEntry["changeFrequency"],
        priority: typeof p.sitemap?.priority === "number" ? p.sitemap.priority : 0.5,
      }),
    ),
  ];
}

export function chunkEntries<T>(entries: T[], size = SITEMAP_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < entries.length; i += size) out.push(entries.slice(i, i + size));
  return out.length ? out : [[]];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export function buildSitemapIndex(site: string, chunkCount: number, lastModified?: string): string {
  const items = Array.from({ length: chunkCount }, (_, i) => `  <sitemap><loc>${esc(`${site}/sitemap/${i}.xml`)}</loc>${lastModified ? `<lastmod>${esc(lastModified)}</lastmod>` : ""}</sitemap>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items.join("\n")}\n</sitemapindex>\n`;
}

export interface LlmsInput {
  shop: Pick<Shop, "name" | "deliveryAreas" | "currency">;
  site: string;
  categories: Pick<Category, "name" | "slug">[];
  products: Product[];
  rates: Rate[];
  pages?: PageSummary[];
  /** the shop has the homeTry entitlement */
  homeTry?: boolean;
  full?: boolean;
}

export function deliverySentence(areas: Shop["deliveryAreas"]): string {
  const cities = [...new Set(areas.flatMap((a) => a.cities))];
  if (!cities.length) return "Insured home delivery.";
  const list = cities.length === 1 ? cities[0] : `${cities.slice(0, -1).join(", ")} and ${cities[cities.length - 1]}`;
  return `We currently deliver only in ${list}.`;
}

function karatOf(p: Product): string {
  return typeof p.customFields?.karat === "number" ? `${p.customFields.karat}K` : "";
}

export function buildLlms({ shop, site, categories, products, rates, pages = [], homeTry = false, full }: LlmsInput): string {
  const rateLine = rates.length ? rates.map((r) => `${r.label} ${formatRate(r.value)}/g`).join(", ") : "";
  const L: string[] = [];
  L.push(`# ${shop.name}`, "");
  L.push(`> ${shop.name} sells BIS hallmarked gold jewellery online. Every price is calculated from the live gold rate, so the price of a piece follows the gold market.`, "");
  L.push("## How pricing works", "");
  L.push("Price = gold value (live gold rate per gram x weight of the piece, for its karat) + making charges + GST (3%). Gold rates update twice a day, and product prices change only when the gold rate changes. The product page shows the full breakdown.");
  if (rateLine) L.push("", `Current rates per gram: ${rateLine}.`);
  L.push("", "## Delivery", "", deliverySentence(shop.deliveryAreas), "");
  L.push("## Categories", "");
  L.push(`- [All jewellery](${site}/shop)`);
  for (const c of categories) L.push(`- [${c.name}](${site}/c/${c.slug})`);
  const info = sitemapPages(pages);
  if (info.length || homeTry) {
    L.push("", "## Pages", "");
    if (homeTry) L.push(`- [Try at home](${site}/try-at-home): book a home visit to try pieces on`);
    for (const pg of info) L.push(`- [${pg.title}](${site}${pg.path})${pg.excerpt ? `: ${pg.excerpt.replace(/\s+/g, " ")}` : ""}`);
  }
  L.push("", "## Products", "");
  for (const p of products) {
    const bits = [typeof p.price === "number" ? formatINR(p.price) : "price on request", karatOf(p), p.weightGrams && p.weightGrams > 0 ? `${Number(p.weightGrams.toFixed(3))} g` : "", p.inStock ? "in stock" : "out of stock"].filter(Boolean);
    L.push(`- [${p.title}](${site}/p/${p.slug}): ${bits.join(", ")}`);
    if (full) {
      const desc = p.description?.trim() || stripHtml(p.descriptionHtml || "");
      if (desc) L.push(`  ${desc.replace(/\s+/g, " ")}`);
      if (p.category) L.push(`  Category: ${p.category.name}`);
      if (p.priceBreakdown?.length) L.push(`  Price breakdown: ${p.priceBreakdown.map((b) => `${b.label} ${formatINR(b.amountMinor)}`).join("; ")}`);
    }
  }
  L.push("");
  return L.join("\n");
}
