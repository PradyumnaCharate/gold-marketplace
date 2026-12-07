import Link from "next/link";
import { Star } from "lucide-react";
import { formatINR } from "@/lib/money";
import type { ProductCard as Card } from "@/lib/types";
import { badgeTags, specOf } from "@/lib/card";
import { ProductImage } from "./ProductImage";
import Image from "next/image";
import { WishlistHeart } from "./WishlistHeart";

export const CARD_SIZES = "(min-width:1100px) 25vw, (min-width:700px) 33vw, 50vw";

export function ProductCard({ p, priority = false, sizes = CARD_SIZES }: { p: Card; priority?: boolean; sizes?: string }) {
  const karat = typeof p.customFields?.karat === "number" ? `${p.customFields.karat}K` : null;
  const spec = specOf(p);
  const tags = p.inStock ? badgeTags(p) : [];
  return (
    <article className="card">
      <div className="ph">
        {(!p.inStock || tags.length > 0) && (
          <div className="badges">
            {!p.inStock && <span className="badge out">Sold out</span>}
            {tags.map((t) => (
              <span key={t} className="badge">
                {t}
              </span>
            ))}
          </div>
        )}
        <WishlistHeart productId={p.id} slug={p.slug} title={p.title} />
        <ProductImage src={p.imageUrl} alt={`${p.title}${karat ? `, ${karat} gold` : ""}`} sizes={sizes} priority={priority} />
        {p.imageUrl && p.secondImageUrl && <Image className="hov" src={p.secondImageUrl} alt="" fill sizes={sizes} loading="lazy" aria-hidden="true" />}
      </div>
      <div className="info">
        <h3>
          <Link href={`/p/${p.slug}`}>{p.title}</Link>
        </h3>
        {spec && <small>{spec}</small>}
        <span className="price">
          {p.fromPriceMinor !== null ? (
            <>
              {p.hasVariants ? "From " : ""}
              {formatINR(p.fromPriceMinor)}
              {p.compareAtFromMinor && p.compareAtFromMinor > p.fromPriceMinor ? <s>{formatINR(p.compareAtFromMinor)}</s> : null}
            </>
          ) : (
            <span className="mut">Price on request</span>
          )}
        </span>
        {p.ratingCount && p.ratingCount > 0 ? (
          <small aria-label={`Rated ${p.ratingAvg} out of 5 from ${p.ratingCount} reviews`}>
            <Star size={12} style={{ display: "inline", verticalAlign: "-1px" }} aria-hidden="true" /> {p.ratingAvg} ({p.ratingCount})
          </small>
        ) : null}
      </div>
    </article>
  );
}
