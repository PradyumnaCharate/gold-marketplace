import { Breadcrumbs } from "@/components/Breadcrumbs";
import { OrderView } from "@/components/OrderView";

export const metadata = { title: "Your order", robots: { index: false, follow: false } };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="wrap" style={{ paddingBottom: 70 }}>
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Your order" }]} />
      <OrderView id={id} />
    </div>
  );
}
