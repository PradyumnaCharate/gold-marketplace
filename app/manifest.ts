import type { MetadataRoute } from "next";
import { getShop } from "@/lib/catalog";
import { sanitizeTheme } from "@/lib/theme";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const shop = await getShop();
  const t = sanitizeTheme(shop.theme);
  return {
    name: shop.name,
    short_name: shop.name.length > 14 ? shop.name.split(" ")[0] : shop.name,
    description: "BIS hallmarked gold jewellery priced at today's gold rate.",
    start_url: "/",
    display: "standalone",
    lang: "en-IN",
    background_color: t["--ivory"],
    theme_color: t["--green"],
    icons: shop.logoUrl ? [{ src: shop.logoUrl, sizes: "any", type: "image/jpeg", purpose: "any" }] : [],
  };
}
