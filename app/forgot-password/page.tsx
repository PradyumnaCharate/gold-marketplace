import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ForgotForm } from "@/components/auth/ForgotForm";
import { getShop } from "@/lib/catalog";
import { features } from "@/lib/features";

export const metadata = { title: "Forgot password", robots: { index: false, follow: false } };

// the flag check (notFound) must follow the shop settings at once: never cache this route
export const dynamic = "force-dynamic";

export default async function Page() {
  const shop = await getShop();
  const f = features(shop.entitlements);
  if (!f.accounts) notFound();
  return (
    <div className="wrap">
      <Suspense>
        <ForgotForm  />
      </Suspense>
    </div>
  );
}
