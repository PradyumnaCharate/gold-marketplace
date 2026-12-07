import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/*?page="], disallow: ["/cart", "/checkout", "/account", "/login", "/register", "/verify-email", "/forgot-password", "/reset-password", "/wishlist", "/orders", "/try-at-home/booking", "/cast/", "/api", "/*?"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
