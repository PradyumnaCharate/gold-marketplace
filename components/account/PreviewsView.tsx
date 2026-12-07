"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { bff } from "@/lib/client";
import { useFlags } from "@/lib/flags";
import { useStore } from "@/lib/store";
import type { ListMeta, SavedPreview } from "@/lib/types";
import { CastButton } from "../cast/CastButton";
import { FormMessage } from "../forms";

const date = (s: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(s));
const PART = { ear: "Ear", neck: "Neck", hand: "Hand" } as const;

function AddToCart({ slug }: { slug: string }) {
  const add = useStore((s) => s.add);
  const toast = useStore((s) => s.showToast);
  const [busy, setBusy] = useState(false);
  const [choose, setChoose] = useState(false);
  const run = async () => {
    setBusy(true);
    const r = await bff<{ variantId: string | null; inStock: boolean; needsChoice: boolean }>(`/api/products/${slug}/buyable`);
    if (!r.ok) toast("This piece is not available right now.");
    else if (!r.data.inStock) toast("This piece is sold out.");
    else if (!r.data.variantId) setChoose(true);
    else if (await add(r.data.variantId, 1)) toast("Added to your cart.");
    setBusy(false);
  };
  return choose ? (
    <Link className="btn" href={`/p/${slug}`}>
      Choose options
    </Link>
  ) : (
    <button type="button" className="btn" onClick={run} disabled={busy}>
      Add to cart
    </button>
  );
}

/** My previews: the AI previews the customer chose to keep. Signed image urls last five minutes, so a broken image reloads the list once. */
export function PreviewsView() {
  const flags = useFlags();
  const sp = useSearchParams();
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const toast = useStore((s) => s.showToast);
  const [data, setData] = useState<{ items: SavedPreview[]; meta: ListMeta } | null>(null);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);

  const load = useCallback(async () => {
    const r = await bff<{ items: SavedPreview[]; meta: ListMeta }>(`/api/tryon/saved?page=${page}`);
    if (r.ok) setData(r.data);
    else setError(r.error.message);
  }, [page]);
  useEffect(() => {
    setData(null);
    void load();
  }, [load]);

  const del = async (id: string) => {
    const r = await bff(`/api/tryon/saved/${id}`, { method: "DELETE" });
    setConfirming(null);
    if (!r.ok) return toast("We could not delete that preview. Please try again.");
    toast("Preview deleted.");
    await load();
  };

  if (error) return <FormMessage kind="err">{error}</FormMessage>;
  if (!data) return <div className="sk" aria-busy="true" aria-label="Loading your previews" style={{ height: 240, borderRadius: 12 }} />;
  const pages = Math.max(1, Math.ceil(data.meta.total / data.meta.pageSize));
  return (
    <div>
      <h2 style={{ fontSize: "1.5rem", marginBottom: 4 }}>My previews</h2>
      <p className="mut" style={{ marginBottom: 14 }}>
        The AI previews you chose to keep. Only you can see them.
      </p>
      {data.items.length === 0 ? (
        <div className="empty">
          <p>You have not saved a preview yet. Open a piece, tap “Try it on” and save the result here.</p>
          <Link className="btn" href="/shop" style={{ marginTop: 14 }}>
            Browse jewellery
          </Link>
        </div>
      ) : (
        <ul className="pvgrid">
          {data.items.map((s) => (
            <li key={s.id} className="box pv">
              <div className="pvimg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={s.thumbnailUrl}
                  alt={`Preview of ${s.product?.title || "a piece"} on your ${s.bodyPart}`}
                  width={320}
                  height={400}
                  loading="lazy"
                  onError={() => {
                    if (reloads < 2) {
                      setReloads((n) => n + 1);
                      void load();
                    }
                  }}
                />
                <span className="ailabel">AI preview</span>
              </div>
              <h3 className="pvt">{s.product ? <Link href={`/p/${s.product.slug}`}>{s.product.title}</Link> : "Piece no longer available"}</h3>
              <p className="mut">
                {PART[s.bodyPart]} · {date(s.createdAt)}
              </p>
              <div className="pvact">
                {s.product && <AddToCart slug={s.product.slug} />}
                <a className="btn alt" href={s.imageUrl} download={`preview-${s.id}.jpg`}>
                  Download
                </a>
                {flags.cast && <CastButton source={{ type: "preview", savedId: s.id }} shots={[{ url: s.imageUrl, alt: `Preview of ${s.product?.title || "a piece"}` }]} />}
                {confirming === s.id ? (
                  <span className="row" role="alert">
                    <button type="button" className="btn" onClick={() => del(s.id)}>
                      Yes, delete
                    </button>
                    <button type="button" className="btn alt" onClick={() => setConfirming(null)}>
                      Keep it
                    </button>
                  </span>
                ) : (
                  <button type="button" className="btn alt" onClick={() => setConfirming(s.id)} aria-label={`Delete preview of ${s.product?.title || "a piece"}`}>
                    Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav className="pager" aria-label="Previews pages">
          {page > 1 ? <Link href={`/account/previews?page=${page - 1}`}>Previous</Link> : <span className="dis">Previous</span>}
          <span aria-current="page">
            Page {page} of {pages}
          </span>
          {page < pages ? <Link href={`/account/previews?page=${page + 1}`}>Next</Link> : <span className="dis">Next</span>}
        </nav>
      )}
    </div>
  );
}
