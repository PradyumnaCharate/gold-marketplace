import { notFound } from "next/navigation";
import { ResetForm } from "@/components/auth/ResetForm";
import { getShop } from "@/lib/catalog";
import { features } from "@/lib/features";
import { param } from "@/lib/security";

export const metadata = { title: "Reset password", robots: { index: false, follow: false } };

// the flag check (notFound) must follow the shop settings at once: never cache this route
export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function Page({ searchParams }: { searchParams: SP }) {
  const shop = await getShop();
  const f = features(shop.entitlements);
  if (!f.accounts) notFound();
  const sp = await searchParams;
  return (
    <div className="wrap">
      <ResetForm email={param(sp.email)} />
    </div>
  );
}
