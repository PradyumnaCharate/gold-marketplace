import { JsonLd } from "@/components/JsonLd";
import { SITE_URL } from "@/lib/env";
import { organizationLd, websiteLd } from "@/lib/jsonld";
import { getShop } from "@/lib/catalog";

/** Public, indexable pages carry the site-wide structured data. Private pages (cart, checkout, account, orders) live outside this group and have none. */
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const shop = await getShop();
  return (
    <>
      {children}
      <JsonLd data={organizationLd(shop, SITE_URL)} />
      <JsonLd data={websiteLd(shop, SITE_URL)} />
    </>
  );
}
