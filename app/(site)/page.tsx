import Link from "next/link";
import type { Metadata } from "next";
import { CategoryTiles } from "@/components/CategoryTiles";
import { ProductCard } from "@/components/ProductCard";
import { ProductImage } from "@/components/ProductImage";
import { getCategoryTree, getListing, getRates, getShop } from "@/lib/catalog";
import { parseFilters } from "@/lib/filters";
import { features } from "@/lib/features";
import { formatRate } from "@/lib/money";

export const revalidate = 60;
/** Home shows the first categories in the admin order; every category is one click away in the header menu, footer and /shop. */
const TILE_MAX = 8;

export async function generateMetadata(): Promise<Metadata> {
  const shop = await getShop();
  const title = `${shop.name} | BIS hallmarked gold jewellery at today's gold rate`;
  const description = "Shop BIS hallmarked gold jewellery. Every price follows the live gold rate and shows gold value, making charges and GST. Insured delivery in Pune.";
  return { title: { absolute: title }, description, alternates: { canonical: "/" }, openGraph: { type: "website", title, description, url: "/", images: shop.logoUrl ? [{ url: shop.logoUrl }] : undefined }, twitter: { card: "summary_large_image", title, description, images: shop.logoUrl ? [shop.logoUrl] : undefined } };
}

export default async function Home() {
  const [shop, categories, newest, rates] = await Promise.all([getShop(), getCategoryTree(), getListing(undefined, { ...parseFilters({}), page: 1 }), getRates()]);
  const all = newest.items;
  const f = features(shop.entitlements);
  const featured = all.filter((p) => p.inStock && p.imageUrl).slice(0, 4);
  const hero = featured[0];
  const maxItems = 5;
  const r22 = rates.find((r) => r.key === "gold_22k");
  return (
    <>
      <section className="wrap hero" aria-labelledby="hero-h">
        <div>
          <h1 id="hero-h">Gold jewellery, priced at today’s gold rate.</h1>
          <p>
            Hallmarked gold jewellery, delivered insured to your home. Every price shows the gold value, making charges and GST, and follows the live gold rate.
          </p>
          <div className="btns">
            <Link className="btn" href="/shop">
              Shop the collection
            </Link>
            <a className="btn alt" href="#how-pricing-works">
              How pricing works
            </a>
          </div>
        </div>
        <div className="demo">
          {hero && <ProductImage src={hero.imageUrl} alt={`${hero.title}, hallmarked gold jewellery`} sizes="(min-width:800px) 40vw, 100vw" priority />}
          {r22 && <span className="tag">Today’s 22K rate · {formatRate(r22.value)}/g</span>}
        </div>
      </section>

      <div className="trust">
        <div className="wrap">
          <ul>
            <li>
              <b>BIS hallmarked</b>Purity you can verify on every piece
            </li>
            <li>
              <b>Insured delivery</b>Home delivery in {shop.deliveryAreas.flatMap((a) => a.cities).join(", ") || "your city"}
            </li>
            <li>{f.homeTry ? <><b>Try at home</b>Free, no obligation</> : <><b>Live gold rate</b>Prices follow the market, updated twice a day</>}</li>
            <li>
              <b>Transparent pricing</b>Making charges and GST shown separately
            </li>
          </ul>
        </div>
      </div>

      <section className="sec wrap" aria-labelledby="cats-h">
        <div className="head">
          <h2 id="cats-h">Shop by category</h2>
          <Link className="btn alt" href="/shop">
            View all
          </Link>
        </div>
        <CategoryTiles categories={categories.slice(0, TILE_MAX)} />
        {categories.length > TILE_MAX && (
          <p className="mut" style={{ marginTop: 16 }}>
            And {categories.length - TILE_MAX} more categories: <Link href="/shop" style={{ textDecoration: "underline" }}>see them all</Link>.
          </p>
        )}
      </section>

      {featured.length > 0 && (
        <section className="sec wrap" style={{ paddingTop: 0 }} aria-labelledby="new-h">
          <div className="head">
            <h2 id="new-h">New arrivals</h2>
            <Link className="btn alt" href="/shop">
              View all
            </Link>
          </div>
          <div className="grid g4">
            {featured.map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
          </div>
        </section>
      )}

      {f.homeTry && (
        <section className="band" aria-labelledby="ht-h">
          <div className="wrap">
            <h2 id="ht-h">Try at home in three steps</h2>
            <div className="steps">
              <div className="step">
                <h3>Shortlist</h3>
                <p>Add up to {maxItems} pieces from their product pages to your try-at-home shortlist.</p>
              </div>
              <div className="step">
                <h3>Book a slot</h3>
                <p>Pick a day and time. A verified agent brings the pieces insured and sealed.</p>
              </div>
              <div className="step">
                <h3>Try and decide</h3>
                <p>Wear them, compare, keep what you love. Pay only for what you keep.</p>
              </div>
            </div>
            <div className="btns" style={{ marginTop: 22 }}>
              <Link className="btn gold" href="/try-at-home">
                Book a home visit
              </Link>
            </div>
          </div>
        </section>
      )}

      <section className="band" id="how-pricing-works" aria-labelledby="how-h">
        <div className="wrap">
          <h2 id="how-h">How our pricing works</h2>
          <div className="steps">
            <div className="step">
              <h3>Live gold rate</h3>
              <p>Gold value is the day’s rate per gram for the piece’s karat, multiplied by its weight. Rates update twice a day.</p>
            </div>
            <div className="step">
              <h3>Making charges</h3>
              <p>Shown as their own line on every product, so you always see what you pay for the craftsmanship.</p>
            </div>
            <div className="step">
              <h3>GST and hallmark</h3>
              <p>GST (3%) is included in the price you see. Each piece is BIS hallmarked.</p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
