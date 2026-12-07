import { Breadcrumbs } from "@/components/Breadcrumbs";
import { CheckoutView } from "@/components/checkout/CheckoutView";
import { getShop } from "@/lib/catalog";

export const metadata = { title: "Checkout", robots: { index: false, follow: false } };

export default async function CheckoutPage() {
  const shop = await getShop();
  const cities = [...new Set(shop.deliveryAreas.flatMap((a) => a.cities))];
  return (
    <div className="wrap">
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Cart", href: "/cart" }, { name: "Checkout" }]} />
      <h1 style={{ fontSize: "clamp(1.7rem,3.4vw,2.5rem)", marginBottom: 18 }}>Checkout</h1>
      <CheckoutView defaultCity={cities.length === 1 ? cities[0] : ""} />
    </div>
  );
}
