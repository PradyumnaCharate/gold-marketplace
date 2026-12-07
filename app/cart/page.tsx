import { Breadcrumbs } from "@/components/Breadcrumbs";
import { CartView } from "@/components/CartView";

export const metadata = { title: "Your cart", robots: { index: false, follow: false }, alternates: { canonical: "/cart" } };

export default function CartPage() {
  return (
    <div className="wrap">
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Cart" }]} />
      <h1 style={{ fontSize: "clamp(1.7rem,3.4vw,2.5rem)", marginBottom: 18 }}>Your cart</h1>
      <CartView />
    </div>
  );
}
