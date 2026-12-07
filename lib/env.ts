import "server-only";

export const env = {
  apiUrl: (process.env.API_URL || "http://localhost:4000").replace(/\/$/, ""),
  shopKey: process.env.SHOP_KEY || "",
  shopSlug: process.env.SHOP_SLUG || "",
};

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100").replace(/\/$/, "");

export const SITE_ORIGIN = new URL(SITE_URL).origin;
export const IS_PROD = process.env.NODE_ENV === "production";

// Every absolute URL the site emits (canonical, Open Graph, JSON-LD, sitemap, robots host, llms.txt) comes from SITE_URL: set NEXT_PUBLIC_SITE_URL
// to the public https address (no path) before `next build`, or search engines get http://localhost links.
if (IS_PROD && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(SITE_URL).hostname)) {
  console.warn("[gold-frontend] NEXT_PUBLIC_SITE_URL is not set to a public address: canonical URLs, sitemaps and JSON-LD point at " + SITE_URL);
}
