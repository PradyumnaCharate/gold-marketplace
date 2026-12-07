import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BookingsList } from "@/components/hometry/BookingsList";
import { getShop } from "@/lib/catalog";
import { features } from "@/lib/features";

export const metadata = { title: "My home visits", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Page() {
  if (!features((await getShop()).entitlements).homeTry) notFound();
  return (
    <Suspense>
      <BookingsList />
    </Suspense>
  );
}
