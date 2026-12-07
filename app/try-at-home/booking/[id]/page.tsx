import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { BookingView } from "@/components/hometry/BookingView";
import { getShop } from "@/lib/catalog";
import { features } from "@/lib/features";

export const metadata = { title: "Your home visit", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!features((await getShop()).entitlements).homeTry || !/^[a-f\d]{24}$/i.test(id)) notFound();
  return (
    <div className="wrap">
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Try at home", href: "/try-at-home" }, { name: "Your visit" }]} />
      <BookingView id={id} />
    </div>
  );
}
