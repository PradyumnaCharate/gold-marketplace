import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Manrope } from "next/font/google";
import type { CSSProperties } from "react";
import "./globals.css";
import { Footer } from "@/components/Footer";
import { CastBar } from "@/components/cast/CastBar";
import { Header } from "@/components/Header";
import type { MenuCategory } from "@/components/CategoryMenu";
import type { Category } from "@/lib/types";
import { Providers } from "@/components/Providers";
import { RateBar } from "@/components/RateBar";
import { Toast } from "@/components/Toast";
import { SITE_URL } from "@/lib/env";
import { features } from "@/lib/features";
import { getCategoryTree, getRates, getShop } from "@/lib/catalog";
import { getPages, menuPages } from "@/lib/pages";
import { sanitizeTheme } from "@/lib/theme";

const serif = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-cormorant", display: "swap" });
const sans = Manrope({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-manrope", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const shop = await getShop();
  const description = `${shop.name}: BIS hallmarked gold jewellery priced at today's live gold rate, with a full price breakdown on every piece.`;
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: `${shop.name} | Gold jewellery at today's gold rate`, template: `%s | ${shop.name}` },
    description,
    applicationName: shop.name,
    alternates: { canonical: "/" },
    robots: { index: true, follow: true },
    icons: shop.logoUrl ? { icon: shop.logoUrl, apple: shop.logoUrl } : undefined,
    manifest: "/manifest.webmanifest",
    openGraph: { type: "website", siteName: shop.name, locale: "en_IN", title: shop.name, description, url: "/", images: shop.logoUrl ? [{ url: shop.logoUrl }] : undefined },
    twitter: { card: "summary_large_image", title: shop.name, description },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const shop = await getShop();
  return { width: "device-width", initialScale: 1, themeColor: sanitizeTheme(shop.theme)["--green"] };
}

/** Only what the menus need crosses to the browser (a shop with hundreds of categories keeps the payload small). */
const menuCat = (c: Category): MenuCategory => ({ name: c.name, slug: c.slug, ...(c.children?.length ? { children: c.children.map(menuCat) } : {}) });

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [shop, categories, rates, pages] = await Promise.all([getShop(), getCategoryTree(), getRates(), getPages()]);
  const f = features(shop.entitlements);
  const vars = sanitizeTheme(shop.theme) as CSSProperties;
  return (
    <html lang="en-IN" className={`${serif.variable} ${sans.variable}`} style={vars}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Providers flags={{ wishlist: f.wishlist && f.accounts, accounts: f.accounts, guestCheckout: f.guestCheckout, googleLogin: f.googleLogin, googleClientId: f.googleLogin ? shop.googleClientId || "" : "", discounts: shop.entitlements?.discounts === true, tryOn: f.tryOn, cast: f.cast, homeTry: f.homeTry, castAppId: process.env.NEXT_PUBLIC_CAST_APP_ID || "", shopName: shop.name, themeColor: typeof shop.theme?.primary === "string" ? shop.theme.primary : undefined }}>
          <RateBar initial={rates} />
          <Header name={shop.name} logoUrl={shop.logoUrl} categories={categories.map(menuCat)} pages={menuPages(pages, "showInHeader")} homeTry={f.homeTry} wishlist={f.wishlist && f.accounts} accounts={f.accounts} />
          <main id="main" tabIndex={-1}>
            {children}
          </main>
          <Footer name={shop.name} categories={categories.map(menuCat)} pages={menuPages(pages, "showInFooter")} homeTry={f.homeTry} />
          {f.cast && <CastBar />}
          <Toast />
        </Providers>
      </body>
    </html>
  );
}
