import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PreviewsView } from "@/components/account/PreviewsView";
import { getShop } from "@/lib/catalog";
import { features } from "@/lib/features";

export const metadata = { title: "My previews", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Page() {
  if (!features((await getShop()).entitlements).tryOn) notFound();
  return (
    <Suspense>
      <PreviewsView />
    </Suspense>
  );
}
