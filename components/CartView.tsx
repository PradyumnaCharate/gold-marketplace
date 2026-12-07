"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { formatINR } from "@/lib/money";
import { useStore } from "@/lib/store";
import type { BreakdownLine, Cart, CartLine } from "@/lib/types";
import { BLUR, RingIcon } from "./ProductImage";
import { Breakdown } from "./ProductBuy";

function sumBreakdown(lines: CartLine[]): BreakdownLine[] {
  const acc = new Map<string, BreakdownLine>();
  for (const l of lines) {
    for (const b of l.priceBreakdown || []) {
      if (b.key === "total") continue;
      const cur = acc.get(b.key);
      if (cur) cur.amountMinor += b.amountMinor * l.quantity;
      else acc.set(b.key, { ...b, amountMinor: b.amountMinor * l.quantity });
    }
  }
  return [...acc.values()].filter((b) => b.kind !== "roundoff" || b.amountMinor !== 0);
}

function Line({ l }: { l: CartLine }) {
  const setQty = useStore((s) => s.setQty);
  const remove = useStore((s) => s.remove);
  const busy = useStore((s) => s.busy);
  return (
    <div className="li">
      <div className="top">
        <div className="ph">{l.imageUrl ? <Image src={l.imageUrl} alt={l.title} fill sizes="84px" placeholder="blur" blurDataURL={BLUR} /> : <RingIcon />}</div>
        <div>
          <h3>{l.title}</h3>
          {l.variantTitle && <small>{l.variantTitle}</small>}
          {!l.available && <p className="msg err">No longer available</p>}
          <div className="row" style={{ marginTop: 8 }}>
            <span className="qty">
              <button type="button" aria-label={`Fewer ${l.title}`} disabled={busy || l.quantity <= 1} onClick={() => setQty(l.variantId, l.quantity - 1)}>
                −
              </button>
              <span aria-live="polite" aria-label={`Quantity ${l.quantity}`}>
                {l.quantity}
              </span>
              <button type="button" aria-label={`More ${l.title}`} disabled={busy} onClick={() => setQty(l.variantId, l.quantity + 1)}>
                +
              </button>
            </span>
            <button type="button" className="lnk" disabled={busy} onClick={() => remove(l.variantId)}>
              Remove<span className="sr-only"> {l.title}</span>
            </button>
          </div>
        </div>
        <b>{formatINR(l.lineTotalMinor)}</b>
      </div>
      {l.priceBreakdown && l.priceBreakdown.length > 0 && (
        <details>
          <summary>Price breakdown{l.quantity > 1 ? ` (per piece, ${formatINR(l.unitAmountMinor)} each)` : ""}</summary>
          <Breakdown lines={l.priceBreakdown} />
        </details>
      )}
    </div>
  );
}

function Summary({ cart }: { cart: Cart }) {
  const [city, setCity] = useState("");
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const rows = sumBreakdown(cart.lines);
  const lineSum = rows.reduce((a, r) => a + r.amountMinor, 0);

  async function check(e: React.FormEvent) {
    e.preventDefault();
    setChecking(true);
    setState(null);
    try {
      const res = await fetch("/api/cart/delivery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ city }) });
      const j = await res.json();
      if (!res.ok || j?.error) setState({ ok: false, text: j?.error?.message || "Could not check delivery." });
      else {
        const q = j.data?.quotes?.[0];
        const days = q?.minDeliveryDays ? ` in ${q.minDeliveryDays}${q.maxDeliveryDays && q.maxDeliveryDays !== q.minDeliveryDays ? `–${q.maxDeliveryDays}` : ""} days` : "";
        const fee = q ? (q.amountMinor === 0 ? "free" : formatINR(q.amountMinor)) : "";
        setState({ ok: true, text: `We deliver to ${city.trim()}${q ? `: ${q.name}, ${fee}${days}.` : "."}` });
      }
    } catch {
      setState({ ok: false, text: "Network problem. Please try again." });
    } finally {
      setChecking(false);
    }
  }

  return (
    <aside className="sum box" style={{ margin: 0 }} aria-label="Order summary">
      <h2 style={{ fontSize: "1.25rem" }}>Order summary</h2>
      <table className="bk" aria-label="Order totals">
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>{r.label}</td>
              <td>{formatINR(r.amountMinor)}</td>
            </tr>
          ))}
          {rows.length > 0 && lineSum !== cart.subtotalMinor && (
            <tr>
              <td>Round off</td>
              <td>{formatINR(cart.subtotalMinor - lineSum)}</td>
            </tr>
          )}
          {cart.discountMinor > 0 && (
            <tr>
              <td>Discount</td>
              <td>-{formatINR(cart.discountMinor)}</td>
            </tr>
          )}
          <tr>
            <td>Total</td>
            <td>{formatINR(cart.grandTotalMinor)}</td>
          </tr>
        </tbody>
      </table>
      <p className="note" style={{ marginBottom: 10 }}>Inclusive of making charges and GST. Price follows today’s gold rate.</p>
      <form onSubmit={check}>
        <h3 style={{ fontSize: "1.1rem", marginBottom: 8 }}>
          <label htmlFor="city">Check delivery</label>
        </h3>
        <div className="row" style={{ margin: "6px 0 4px" }}>
          <input id="city" type="text" placeholder="Your city" value={city} maxLength={80} autoComplete="address-level2" onChange={(e) => setCity(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
          <button className="btn alt" type="submit" disabled={checking || !city.trim()} style={{ padding: "10px 18px" }}>
            Check
          </button>
        </div>
        <div role="status" aria-live="polite">
          {state && <p className={`msg ${state.ok ? "ok" : "err"}`}>{state.text}</p>}
        </div>
      </form>
      <Link className="btn gold full" href="/checkout" style={{ marginTop: 12 }}>
        Continue to checkout
      </Link>
      <ul className="ticks">
        <li>BIS hallmarked, certificate included</li>
        <li>Insured home delivery</li>
      </ul>
    </aside>
  );
}

export function CartView() {
  const cart = useStore((s) => s.cart);
  const loaded = useStore((s) => s.loaded);
  const refresh = useStore((s) => s.refresh);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!loaded) {
    return (
      <div aria-busy="true" aria-label="Loading cart" className="cart">
        <div>
          {[0, 1].map((i) => (
            <div key={i} className="sk" style={{ height: 110, marginBottom: 12, borderRadius: 12 }} />
          ))}
        </div>
        <div className="sk" style={{ height: 300, borderRadius: 12 }} />
      </div>
    );
  }
  if (!cart || cart.lines.length === 0) {
    return (
      <div className="empty">
        <h2 style={{ marginBottom: 10, color: "var(--ink)" }}>Your cart is empty</h2>
        <p>Add a few pieces to see them here.</p>
        <Link className="btn" href="/shop" style={{ marginTop: 18 }}>
          Browse jewellery
        </Link>
      </div>
    );
  }
  return (
    <div className="cart">
      <div>
        {cart.warnings?.length > 0 && cart.warnings.map((w, i) => <p key={i} className="msg err">{String(w)}</p>)}
        {cart.lines.map((l) => (
          <Line key={l.variantId} l={l} />
        ))}
      </div>
      <Summary cart={cart} />
    </div>
  );
}
