import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { clip, clipDescription } from "@/lib/seo-text";
import { Breadcrumbs } from "./Breadcrumbs";
import { ClearFilters, FilterPanel, FilterSheet, SortSelect } from "./FilterControls";
import { JsonLd } from "./JsonLd";
import { Pagination } from "./Pagination";
import { CARD_SIZES, ProductCard } from "./ProductCard";
import { SITE_URL } from "@/lib/env";
import { getBounds, getCategories, getCategoryTree, getKaratFacets, getListing, getShop } from "@/lib/catalog";
import { appliedTags, hasFilterParams, listingHref, parseFilters, type Filters, type RawParams } from "@/lib/filters";
import type { Category } from "@/lib/types";
import { breadcrumbLd, collectionPageLd } from "@/lib/jsonld";
import { rupeeBounds } from "@/lib/listing";
import { formatINR } from "@/lib/money";

function findNode(list: Category[], slug: string): Category | undefined {
  for (const c of list) {
    if (c.slug === slug) return c;
    const k = c.children?.length ? findNode(c.children, slug) : undefined;
    if (k) return k;
  }
  return undefined;
}

export interface ListingCtx {
  basePath: string;
  title: string;
  description: string;
  categorySlug?: string;
  filters: Filters;
}

async function ctxFor(categorySlug: string | undefined, sp: RawParams): Promise<ListingCtx | null> {
  const filters = parseFilters(sp);
  if (!categorySlug) {
    return {
      basePath: "/shop",
      title: filters.q ? `Search results for “${filters.q.slice(0, 60)}”` : "The collection",
      description: "Browse all hallmarked gold jewellery. Prices follow the live gold rate and include a full breakdown of gold value, making charges and GST.",
      filters,
    };
  }
  const cat = (await getCategories()).find((c) => c.slug === categorySlug);
  if (!cat) return null;
  return {
    basePath: `/c/${cat.slug}`,
    title: cat.name,
    categorySlug: cat.slug,
    description: cat.description?.trim() || `Shop ${cat.name} in BIS hallmarked gold. Prices follow the live gold rate with a full breakdown of gold value, making charges and GST.`,
    filters,
  };
}

export async function listingMetadata(categorySlug: string | undefined, sp: RawParams): Promise<Metadata> {
  const ctx = await ctxFor(categorySlug, sp);
  if (!ctx) return { title: "Page not found", robots: { index: false } };
  const { filters } = ctx;
  const filtered = hasFilterParams(filters);
  const paged = filters.page > 1;
  const canonical = !filtered && paged ? listingHref(ctx.basePath, filters) : ctx.basePath;
  const rawTitle = categorySlug ? `${ctx.title}: gold jewellery at today's gold rate${paged && !filtered ? ` (page ${filters.page})` : ""}` : filters.q ? `Search results for “${filters.q}”` : `All gold jewellery${paged && !filtered ? ` (page ${filters.page})` : ""}`;
  const [cats, shop] = await Promise.all([getCategories(), getShop()]);
  const title = clip(rawTitle, Math.max(30, 66 - (shop.name.length + 3)));
  const description = clipDescription(ctx.description);
  const img = cats.find((c) => c.slug === categorySlug)?.imageUrl || shop.logoUrl;
  return {
    title,
    description,
    alternates: { canonical },
    robots: filtered ? { index: false, follow: true } : { index: true, follow: true },
    openGraph: { type: "website", title, description, url: canonical, images: img ? [{ url: img }] : undefined },
    twitter: { card: "summary_large_image", title, description, images: img ? [img] : undefined },
  };
}

export async function ListingPage({ categorySlug, searchParams }: { categorySlug?: string; searchParams: RawParams }) {
  const ctx = await ctxFor(categorySlug, searchParams);
  if (!ctx) notFound();
  const { filters, basePath } = ctx;
  const [tree, flat, view, karats, bounds] = await Promise.all([getCategoryTree(), getCategories(), getListing(ctx.categorySlug, filters), getKaratFacets(ctx.categorySlug), getBounds(ctx.categorySlug)]);
  const hints = { price: rupeeBounds(bounds.priceRange), weight: bounds.weightRange };
  if (filters.page > view.pages && filters.page > 1) notFound();
  const tags = appliedTags(filters, (r) => formatINR(r * 100));
  const filterNav = { basePath, filters };
  const here = flat.find((c) => c.slug === categorySlug);
  const trail = here?.trail ?? [];
  const crumbs = [{ name: "Home", href: "/" }, ...(categorySlug ? [{ name: "Shop", href: "/shop" }, ...trail.map((t) => ({ name: t.name, href: `/c/${t.slug}` })), { name: ctx.title }] : [{ name: "Shop" }])];
  const ldCrumbs = [{ name: "Home", path: "/" }, ...(categorySlug ? [{ name: "Shop", path: "/shop" }, ...trail.map((t) => ({ name: t.name, path: `/c/${t.slug}` })), { name: ctx.title, path: basePath }] : [{ name: "Shop", path: "/shop" }])];
  // chips: the subcategories of the current category when it has any, else the top level. A few are shown, the rest sit in a disclosure (all links stay in the HTML).
  const subs = here ? (findNode(tree, here.slug)?.children ?? []) : [];
  const siblings = subs.length ? subs : here && trail.length ? (findNode(tree, trail[trail.length - 1].slug)?.children ?? []) : tree;
  const CHIP_MAX = 10;
  const chipLink = (c: { name: string; slug: string }) => (
    <Link key={c.slug} className="chip" href={`/c/${c.slug}`} aria-current={c.slug === categorySlug ? "page" : undefined} title={c.name}>
      <span>{c.name}</span>
    </Link>
  );
  return (
    <div className="wrap">
      <Breadcrumbs items={crumbs} />
      <h1 style={{ fontSize: "clamp(1.7rem,3.4vw,2.5rem)" }}>{ctx.title}</h1>
      <nav className="chips" aria-label="Categories">
        <Link className="chip" href="/shop" aria-current={!categorySlug ? "page" : undefined}>
          All
        </Link>
        {trail.length > 0 && (
          <Link className="chip" href={`/c/${trail[trail.length - 1].slug}`} title={trail[trail.length - 1].name}>
            <span>← {trail[trail.length - 1].name}</span>
          </Link>
        )}
        {siblings.slice(0, CHIP_MAX).map(chipLink)}
      </nav>
      {siblings.length > CHIP_MAX && (
        <details className="chipmore">
          <summary>More categories ({siblings.length - CHIP_MAX})</summary>
          <div className="chipmore-list">{siblings.slice(CHIP_MAX).map(chipLink)}</div>
        </details>
      )}
      <div className="shop">
        <aside className="fside" aria-label="Filters">
          <FilterPanel {...filterNav} karats={karats} hints={hints} idp="side" />
          <ClearFilters {...filterNav} />
        </aside>
        <div>
          <div className="tb">
            <span className="mut" role="status">
              {view.total} {view.total === 1 ? "piece" : "pieces"}
            </span>
            <div className="row">
              <FilterSheet {...filterNav} karats={karats} hints={hints} />
              <SortSelect {...filterNav} />
            </div>
          </div>
          <div className="tags" aria-label="Applied filters">
            {tags.map((t) => (
              <Link key={t.id} href={listingHref(basePath, t.next)} aria-label={`Remove filter ${t.label}`}>
                {t.label} ✕
              </Link>
            ))}
          </div>
          {view.items.length ? (
            <>
            <h2 className="sr-only">Pieces</h2>
            <ul className="grid" style={{ listStyle: "none", padding: 0 }}>
              {view.items.map((p, i) => (
                <li key={p.id} style={{ display: "contents" }}>
                  <ProductCard p={p} priority={i < 4} sizes={CARD_SIZES} />
                </li>
              ))}
            </ul>
            </>
          ) : (
            <div className="empty">
              <h2 style={{ fontSize: "1.25rem", color: "var(--ink)", marginBottom: 8 }}>{filters.q ? `No pieces found for “${filters.q.slice(0, 60)}”` : "Nothing matches these filters"}</h2>
              <p>{filters.q ? "Check the spelling, try a shorter word such as “ring” or “chain”, or remove a filter." : "Try a higher price or remove a filter."}</p>
              <ClearFilters {...filterNav} className="btn alt" label="Clear all filters" />
            </div>
          )}
          <Pagination basePath={basePath} filters={filters} page={view.page} pages={view.pages} />
        </div>
      </div>
      <JsonLd data={breadcrumbLd(ldCrumbs, SITE_URL)} />
      <JsonLd data={collectionPageLd({ name: ctx.title, description: ctx.description, path: listingHref(basePath, filters), cards: view.items, site: SITE_URL, offset: (view.page - 1) * view.pageSize })} />
    </div>
  );
}
