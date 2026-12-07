"use client";
import { Heart } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/lib/auth-store";
import { useAuthModal } from "@/lib/auth-modal";
import { useFlags } from "@/lib/flags";

interface Props {
  productId: string;
  slug: string;
  title: string;
  /** product page: the selected variant */
  variantId?: string | null;
  className?: string;
}

/** Heart toggle. Guests get the sign-in modal; after signing in the heart is applied and they stay on the page. Renders nothing when the shop has no wishlist. */
export function WishlistHeart({ productId, slug, title, variantId, className = "heart" }: Props) {
  const flags = useFlags();
  const loaded = useAuth((s) => s.loaded);
  const on = useAuth((s) => (s.wish[productId]?.length ?? 0) > 0);
  const toggle = useAuth((s) => s.toggleWish);
  const openAuth = useAuthModal((s) => s.openAuth);
  const [busy, setBusy] = useState(false);
  if (!flags.wishlist) return null;
  return (
    <button
      type="button"
      className={className}
      aria-pressed={on}
      aria-label={on ? `Remove ${title} from wishlist` : `Save ${title} to wishlist`}
      disabled={busy || !loaded}
      onClick={async () => {
        setBusy(true);
        const r = await toggle({ productId, slug, variantId: variantId || undefined });
        setBusy(false);
        if (r === "login") openAuth({ onDone: () => void toggle({ productId, slug, variantId: variantId || undefined }) });
      }}
    >
      <Heart aria-hidden="true" fill={on ? "currentColor" : "none"} />
    </button>
  );
}
