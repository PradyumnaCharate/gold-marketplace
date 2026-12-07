"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-store";
import { SHORTLIST_MAX, useShortlist } from "@/lib/shortlist";
import { useStore } from "@/lib/store";
import type { BodyPart } from "@/lib/types";
import { CastButton } from "./cast/CastButton";
import { readResume } from "./tryon/TryOnDialog";

// the dialog (and, inside it, MediaPipe) is only downloaded when the shopper asks for it
const TryOnDialog = dynamic(() => import("./tryon/TryOnDialog").then((m) => m.TryOnDialog), { ssr: false });

export interface ExtraProps {
  product: { id: string; slug: string; title: string; imageUrl: string | null };
  /** body part the piece is tried on (only when the shop has try-on and the piece is enabled) */
  tryOn: BodyPart | null;
  cast: boolean;
  homeTry: boolean;
  images: { url: string; alt: string }[];
  partLabel: string;
}

/**
 * Try it on, Cast to TV and the try-at-home shortlist. Each button exists only when the shop has that module on
 * (the server decides from the shop's entitlements), so a shop without them shows nothing here.
 */
export function ExtraActions({ x, variantId, canShortlist }: { x: ExtraProps; variantId: string | null; canShortlist: boolean }) {
  const toast = useStore((s) => s.showToast);
  const customer = useAuth((s) => s.customer);
  const authLoaded = useAuth((s) => s.loaded);
  const items = useShortlist((s) => s.items);
  const add = useShortlist((s) => s.add);
  const remove = useShortlist((s) => s.remove);
  const [tryOpen, setTryOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [resume, setResume] = useState<string | null>(null);

  // back from logging in to save a preview: reopen it
  useEffect(() => {
    if (!x.tryOn || !authLoaded || !customer) return;
    const r = readResume();
    if (r && r.slug === x.product.slug) {
      setResume(r.jobId);
      setMounted(true);
      setTryOpen(true);
    }
  }, [x.tryOn, x.product.slug, authLoaded, customer]);

  if (!x.tryOn && !x.cast && !x.homeTry) return null;
  const inList = !!variantId && items.some((i) => i.variantId === variantId);
  const toggle = () => {
    if (!variantId) return;
    if (inList) {
      remove(variantId);
      return toast("Removed from your try-at-home shortlist.");
    }
    const r = add({ variantId, productId: x.product.id, slug: x.product.slug, title: x.product.title, imageUrl: x.product.imageUrl });
    toast(r === "full" ? `Your shortlist is full (${SHORTLIST_MAX} pieces). Remove one to add another.` : "Added to your try-at-home shortlist.");
  };

  return (
    <div className="box g" id="tryon-box">
      <h2 style={{ fontSize: "1.35rem" }}>{x.tryOn ? "See it on you first" : x.homeTry ? "Try it at home" : "Show it on a big screen"}</h2>
      <p className="mut" style={{ fontSize: ".9rem", margin: "4px 0 12px" }}>
        {x.tryOn ? `Upload a photo for a preview on your ${x.partLabel}.` : null}
        {x.cast ? " Cast the photos to your TV." : null}
        {x.homeTry ? " Or shortlist it and book a home visit." : null}
      </p>
      <div className="row">
        {x.tryOn && (
          <button
            type="button"
            className="btn gold"
            onClick={() => {
              setMounted(true);
              setTryOpen(true);
            }}
            onPointerEnter={() => void import("./tryon/TryOnDialog")}
          >
            Try it on
          </button>
        )}
        {x.cast && <CastButton source={{ type: "product", slug: x.product.slug }} shots={x.images} />}
        {x.homeTry && canShortlist && variantId && (
          <button type="button" className="btn alt" aria-pressed={inList} onClick={toggle}>
            {inList ? "In your shortlist" : "Add to try-at-home shortlist"}
          </button>
        )}
      </div>
      {x.homeTry && items.length > 0 && (
        <p className="mut" style={{ fontSize: ".85rem", marginTop: 10 }}>
          <Link href="/try-at-home" className="ul">
            Your shortlist ({items.length} of {SHORTLIST_MAX})
          </Link>
        </p>
      )}
      {x.tryOn && mounted && <TryOnDialog product={{ ...x.product, bodyPart: x.tryOn }} open={tryOpen} onClose={() => { setTryOpen(false); setResume(null); }} resumeJobId={resume} />}
    </div>
  );
}
