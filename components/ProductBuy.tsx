"use client";
import { useState } from "react";
import { formatINR } from "@/lib/money";
import { useStore } from "@/lib/store";
import type { BreakdownLine, Variant } from "@/lib/types";
import { ExtraActions, type ExtraProps } from "./ExtraActions";
import { WishlistHeart } from "./WishlistHeart";

export interface BuyProps {
  productId?: string;
  slug?: string;
  title: string;
  specLine: string;
  weightLabel: string;
  isDynamic: boolean;
  hasVariants: boolean;
  variants: Variant[];
  base: { variantId: string | null; price: number | null; compareAt: number | null; inStock: boolean; breakdown: BreakdownLine[] | null };
}

const vid = (v: Variant) => v.id || v.variantId || "";
const vlabel = (v: Variant) => v.title || (Array.isArray(v.optionValues) ? v.optionValues.join(" / ") : v.optionValues ? Object.values(v.optionValues).join(" / ") : vid(v));

export function Breakdown({ lines }: { lines: BreakdownLine[] }) {
  return (
    <table className="bk" aria-label="Price breakdown">
      <tbody>
        {lines.map((l) => (
          <tr key={l.key}>
            <td>{l.label}</td>
            <td>{formatINR(l.amountMinor)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ProductBuy({ productId, slug, title, specLine, weightLabel, isDynamic, variants, base, extra }: BuyProps & { extra?: ExtraProps }) {
  const usable = variants.filter((v) => vid(v));
  const [sel, setSel] = useState(usable[0] ? vid(usable[0]) : "");
  const add = useStore((s) => s.add);
  const busy = useStore((s) => s.busy);
  const v = usable.find((x) => vid(x) === sel);
  const variantId = v ? vid(v) : base.variantId;
  const price = v ? (v.price ?? null) : base.price;
  const compareAt = v ? (v.compareAtPrice ?? null) : base.compareAt;
  const inStock = v ? v.inStock !== false : base.inStock;
  const breakdown = (v?.priceBreakdown?.length ? v.priceBreakdown : v ? null : base.breakdown) || null;
  const canBuy = !!variantId && price !== null && inStock;
  const label = !inStock ? "Sold out" : price === null ? "Unavailable" : "Add to cart";

  return (
    <>
      <p className="mut">{specLine}</p>
      <div className="big" style={{ marginTop: 14 }}>
        {price !== null ? formatINR(price) : "Price on request"}
        {compareAt && price !== null && compareAt > price ? <s style={{ fontSize: "1rem", fontWeight: 400, color: "var(--muted)", marginLeft: 8 }}>{formatINR(compareAt)}</s> : null}
      </div>
      {price !== null && (
        <small>{isDynamic ? "Inclusive of making charges and GST. Price follows today’s gold rate." : "Inclusive of all taxes."}</small>
      )}
      {price === null && <small>This piece is not priced yet. Please check back soon.</small>}
      {breakdown && breakdown.length > 0 && <Breakdown lines={breakdown} />}
      {usable.length > 1 && (
        <div className="row" style={{ margin: "14px 0" }}>
          <label className="mut" htmlFor="variant">
            Option
          </label>
          <select id="variant" value={sel} onChange={(e) => setSel(e.target.value)}>
            {usable.map((x) => (
              <option key={vid(x)} value={vid(x)} disabled={x.inStock === false}>
                {vlabel(x)}
                {x.inStock === false ? " (sold out)" : ""}
              </option>
            ))}
          </select>
        </div>
      )}
      {extra && <ExtraActions x={extra} variantId={variantId} canShortlist={inStock && !!variantId} />}
      <div className="btns">
        <button type="button" className="btn" style={{ flex: 1 }} disabled={!canBuy || busy} onClick={() => variantId && add(variantId, 1)}>
          {label}
        </button>
        {productId && slug && <WishlistHeart className="heart wide" productId={productId} slug={slug} title={title} variantId={variantId} />}
      </div>
      <div className="sbar">
        <div>
          <b>{price !== null ? formatINR(price) : "Price on request"}</b>
          <br />
          <small>{weightLabel}</small>
        </div>
        <button type="button" className="btn" style={{ padding: "11px 20px" }} disabled={!canBuy || busy} onClick={() => variantId && add(variantId, 1)} aria-label={`${label}: ${title}`}>
          {label}
        </button>
      </div>
    </>
  );
}
