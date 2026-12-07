"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-store";
import { bff } from "@/lib/client";
import { formatINR } from "@/lib/money";
import { useStore } from "@/lib/store";
import type { WishlistItem } from "@/lib/types";
import { FormMessage } from "./forms";
import { BLUR, RingIcon } from "./ProductImage";

/** 180 saved pieces must not become 180 rows at once. */
const WL_PAGE = 24;

export function WishlistView() {
  const customer = useAuth((s) => s.customer);
  const loaded = useAuth((s) => s.loaded);
  const router = useRouter();
  const add = useStore((s) => s.add);
  const [items, setItems] = useState<WishlistItem[] | null>(null);
  const [error, setError] = useState("");
  const [shown, setShown] = useState(WL_PAGE);
  const loadStore = useAuth((s) => s.loadWishlist);

  useEffect(() => {
    if (loaded && !customer) router.replace("/login?next=%2Fwishlist");
  }, [loaded, customer, router]);

  const load = useCallback(async () => {
    const r = await bff<{ items: WishlistItem[] }>("/api/wishlist");
    if (r.ok) setItems(r.data.items);
    else setError(r.error.message);
  }, []);
  useEffect(() => {
    if (customer) void load();
  }, [customer, load]);

  async function remove(variantId: string) {
    const r = await bff<{ items: WishlistItem[] }>(`/api/wishlist/items/${variantId}`, { method: "DELETE" });
    if (r.ok) {
      setItems(r.data.items);
      void loadStore();
    } else setError(r.error.message);
  }
  async function move(i: WishlistItem) {
    if (await add(i.variantId, 1)) await remove(i.variantId);
  }

  if (!loaded || !customer || !items) return <div className="sk" aria-busy="true" aria-label="Loading your wishlist" style={{ height: 200, borderRadius: 12 }} />;
  return (
    <div>
      <FormMessage kind="err">{error}</FormMessage>
      {items.length === 0 ? (
        <div className="empty">
          <h2 style={{ marginBottom: 10, color: "var(--ink)" }}>Your wishlist is empty</h2>
          <p>Tap the heart on a piece to save it here.</p>
          <Link className="btn" href="/shop" style={{ marginTop: 18 }}>
            Browse jewellery
          </Link>
        </div>
      ) : (
        <ul className="wl">
          {items.slice(0, shown).map((i) => (
            <li key={i.variantId} className="li">
              <div className="top">
                <div className="ph">{i.imageUrl ? <Image src={i.imageUrl} alt="" fill sizes="84px" placeholder="blur" blurDataURL={BLUR} /> : <RingIcon />}</div>
                <div>
                  <h3>{i.available && i.slug ? <Link href={`/p/${i.slug}`}>{i.title}</Link> : "No longer available"}</h3>
                  {i.variantTitle && <small>{i.variantTitle}</small>}
                  {i.available && i.inStock === false && <p className="msg err">Sold out</p>}
                  <div className="row" style={{ marginTop: 8 }}>
                    {i.available && i.inStock !== false && (
                      <button type="button" className="btn" style={{ padding: "9px 16px" }} onClick={() => move(i)} aria-label={`Move ${i.title} to cart`}>
                        Move to cart
                      </button>
                    )}
                    <button type="button" className="lnk" onClick={() => remove(i.variantId)}>
                      Remove<span className="sr-only"> {i.title || "item"}</span>
                    </button>
                  </div>
                </div>
                <b>{i.priceMinor !== undefined ? formatINR(i.priceMinor) : ""}</b>
              </div>
            </li>
          ))}
        </ul>
      )}
      {items.length > shown && (
        <div style={{ textAlign: "center", marginTop: 20 }}>
          <p className="mut" role="status">
            Showing {shown} of {items.length}
          </p>
          <button type="button" className="btn alt" style={{ marginTop: 10 }} onClick={() => setShown((n) => n + WL_PAGE)}>
            Show more
          </button>
        </div>
      )}
    </div>
  );
}
