import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { AccountShell } from "@/components/account/AccountShell";
import { getShop } from "@/lib/catalog";
import { features } from "@/lib/features";

export const accountMetadata = { title: "My account", robots: { index: false, follow: false } };

/**
 * The account area's frame. Every account segment has its own layout that calls this with the entitlement it needs, so a route whose
 * module is off answers 404 before anything is streamed (a nested layout under a shared parent would already have sent a 200).
 */
export async function AccountFrame({ children, need }: { children: React.ReactNode; need?: "tryOn" | "homeTry" }) {
  const f = features((await getShop()).entitlements);
  if (!f.accounts || (need && !f[need])) notFound();
  return (
    <div className="wrap">
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "My account" }]} />
      <h1 style={{ fontSize: "clamp(1.7rem,3.4vw,2.5rem)", marginBottom: 18 }}>My account</h1>
      <AccountShell wishlist={f.wishlist} tryOn={f.tryOn} homeTry={f.homeTry}>
        {children}
      </AccountShell>
    </div>
  );
}
