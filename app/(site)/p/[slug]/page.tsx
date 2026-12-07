import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { MapPin } from "lucide-react";
import { clip, clipDescription } from "@/lib/seo-text";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { Gallery } from "@/components/Gallery";
import { JsonLd } from "@/components/JsonLd";
import { ProductBuy } from "@/components/ProductBuy";
import { ProductCard } from "@/components/ProductCard";
import { getAllProducts, getProduct, getShop } from "@/lib/catalog";
import { SITE_URL } from "@/lib/env";
import { features } from "@/lib/features";
import { breadcrumbLd, productDescription, productLd } from "@/lib/jsonld";
import { formatGrams } from "@/lib/money";
import { deliverySentence } from "@/lib/seo-docs";

export const revalidate = 60;

export async function generateStaticParams() {
  return (await getAllProducts().catch(() => [])).slice(0, 200).map((p) => ({ slug: p.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProduct((await params).slug);
  if (!p) return { title: "Piece not found", robots: { index: false, follow: false } };
  const shopName = (await getShop()).name;
  // the layout appends " | shop name": keep the whole <title> near 65 characters
  const title = clip(p.seo?.title?.trim() || p.title, Math.max(30, 66 - (shopName.length + 3)));
  const description = clipDescription(p.seo?.description?.trim() || productDescription(p));
  const images = (p.images?.length ? p.images.map((i) => i.url) : p.imageUrl ? [p.imageUrl] : []).slice(0, 4);
  return {
    title,
    description,
    alternates: { canonical: `/p/${p.slug}` },
    robots: { index: true, follow: true },
    openGraph: { type: "website", title, description, url: `/p/${p.slug}`, images: images.map((url) => ({ url, alt: p.title })) },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function ProductPage({ params }: Props) {
  const [p, shop] = await Promise.all([getProduct((await params).slug), getShop()]);
  if (!p) notFound();
  const f = features(shop.entitlements);
  const karat = typeof p.customFields?.karat === "number" ? (p.customFields.karat as number) : null;
  const weight = formatGrams(p.weightGrams);
  const specLine = [karat ? `${karat}K gold` : "Gold", weight, "BIS hallmarked"].filter(Boolean).join(" · ");
  const weightLabel = [karat ? `${karat}K` : "", weight].filter(Boolean).join(" · ");
  const images = p.images?.length ? p.images : p.imageUrl ? [{ url: p.imageUrl, alt: "" }] : [];
  const cities = [...new Set(shop.deliveryAreas.flatMap((a) => a.cities))];
  const crumbs = [{ name: "Home", href: "/" }, ...(p.category ? [{ name: p.category.name, href: `/c/${p.category.slug}` }] : []), { name: p.title }];
  const ldCrumbs = [{ name: "Home", path: "/" }, ...(p.category ? [{ name: p.category.name, path: `/c/${p.category.slug}` }] : []), { name: p.title, path: `/p/${p.slug}` }];
  const partLabel = p.category?.name.toLowerCase() || "jewellery";

  return (
    <div className="wrap">
      <Breadcrumbs items={crumbs} />
      <div className="pd">
        <Gallery images={images} title={p.title} badge={!p.inStock ? "Sold out" : undefined} />
        <div>
          <h1 className="ptitle" data-long={p.title.length > 50 ? "1" : undefined} style={{ fontSize: "clamp(2rem,4vw,3rem)" }}>{p.title}</h1>
          <ProductBuy
            productId={p.id}
            slug={p.slug}
            title={p.title}
            specLine={specLine}
            weightLabel={weightLabel}
            isDynamic={p.isDynamic}
            hasVariants={p.hasVariants}
            variants={p.variants ?? []}
            base={{ variantId: p.variantId ?? null, price: p.price, compareAt: p.compareAtPrice, inStock: p.inStock, breakdown: p.priceBreakdown }}
            extra={
              f.tryOn || f.cast || f.homeTry
                ? {
                    product: { id: p.id, slug: p.slug, title: p.title, imageUrl: p.imageUrl },
                    tryOn: f.tryOn && p.tryOn?.enabled ? p.tryOn.bodyPart : null,
                    cast: f.cast,
                    homeTry: f.homeTry,
                    images: images.map((i, n) => ({ url: i.url, alt: i.alt || `${p.title}, picture ${n + 1}` })),
                    partLabel: p.tryOn?.bodyPart || partLabel,
                  }
                : undefined
            }
          />
          {cities.length > 0 && (
            <p className="note" style={{ marginTop: 10, display: "flex", gap: 6, alignItems: "center" }}>
              <MapPin size={14} aria-hidden="true" />
              {cities.length === 1 ? `We deliver only in ${cities[0]}.` : deliverySentence(shop.deliveryAreas)}
            </p>
          )}
          <ul className="ticks">
            <li>Hallmark certificate included</li>
            <li>Insured home delivery</li>
            <li>Price follows today’s gold rate</li>
          </ul>
          <details open>
            <summary>Details</summary>
            <p>
              {karat ? `Purity ${karat}K` : "Gold"}
              {weight ? ` · Weight ${weight}` : ""}
              {p.category ? ` · Category: ${p.category.name}` : ""}
              {p.sku ? ` · SKU ${p.sku}` : ""}
            </p>
            {p.descriptionHtml ? <div className="rich" dangerouslySetInnerHTML={{ __html: p.descriptionHtml }} /> : null}
          </details>
          <details>
            <summary>Hallmark and certificate</summary>
            <p>Every piece carries a BIS hallmark and ships with a purity certificate.</p>
          </details>
          <details>
            <summary>Delivery</summary>
            <p>{deliverySentence(shop.deliveryAreas)} Delivery is insured.</p>
          </details>
        </div>
      </div>
      {p.pairsWith?.length > 0 && (
        <section className="sec" style={{ paddingTop: 20 }} aria-labelledby="pairs-h">
          <h2 id="pairs-h">Pairs well with</h2>
          <p className="mut">Chosen to match the style of this piece.</p>
          <div className="pairs">
            {p.pairsWith.slice(0, 3).map((x) => (
              <ProductCard key={x.id} p={x} sizes="(min-width:800px) 33vw, 50vw" />
            ))}
          </div>
        </section>
      )}
      <JsonLd data={productLd(p, shop, SITE_URL)} />
      <JsonLd data={breadcrumbLd(ldCrumbs, SITE_URL)} />
    </div>
  );
}
