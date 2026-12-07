import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { WishlistView } from "@/components/WishlistView";
import { getShop } from "@/lib/catalog";
import { features } from "@/lib/features";

export const metadata = { title: "Wishlist", robots: { index: false, follow: false } };

// the flag check (notFound) must follow the shop settings at once: never cache this route
export const dynamic = "force-dynamic";

export default async function WishlistPage() {
  const f = features((await getShop()).entitlements);
  if (!f.accounts || !f.wishlist) notFound();
  return (
    <div className="wrap" style={{ paddingBottom: 70 }}>
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Wishlist" }]} />
      <h1 style={{ fontSize: "clamp(1.7rem,3.4vw,2.5rem)", marginBottom: 18 }}>Your wishlist</h1>
      <WishlistView />
    </div>
  );
}
