import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BookingFlow } from "@/components/hometry/BookingFlow";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { JsonLd } from "@/components/JsonLd";
import { ApiError, sf } from "@/lib/api";
import { getShop } from "@/lib/catalog";
import { SITE_URL } from "@/lib/env";
import { features } from "@/lib/features";
import { shortlistLimit } from "@/lib/home-try";
import { breadcrumbLd } from "@/lib/jsonld";
import type { HomeTryConfig } from "@/lib/types";

export const revalidate = 60;

async function load(): Promise<HomeTryConfig | null> {
  if (!features((await getShop()).entitlements).homeTry) return null;
  try {
    return await sf<HomeTryConfig>("/home-try/config", { revalidate: 60, tags: ["home-try"] });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const c = await load();
  if (!c) return { title: "Page not found", robots: { index: false, follow: false } };
  const cities = c.serviceCities.join(", ");
  const description = `Shortlist up to 5 pieces and book a home visit${cities ? ` in ${cities}` : ""}. Try them on at home and pay only for what you keep.`;
  return { title: "Try gold jewellery at home", description, alternates: { canonical: "/try-at-home" }, robots: { index: true, follow: true }, openGraph: { type: "website", title: "Try gold jewellery at home", description, url: "/try-at-home" }, twitter: { card: "summary", title: "Try gold jewellery at home", description } };
}

export default async function TryAtHomePage() {
  const config = await load();
  if (!config) notFound();
  const n = shortlistLimit(config.maxItems);
  return (
    <div className="wrap">
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Try at home" }]} />
      <h1 style={{ fontSize: "clamp(1.9rem,4vw,2.9rem)" }}>Try at home</h1>
      <p className="lede" style={{ maxWidth: 680 }}>
        Shortlist up to {n} {n === 1 ? "piece" : "pieces"}, pick a time, and we bring them to your door. Wear them, compare, keep what you love.
        {config.serviceCities.length > 0 && ` Currently available in ${config.serviceCities.join(", ")}.`}
      </p>
      <div className="htwrap">
        <BookingFlow config={config} />
      </div>
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Try at home", path: "/try-at-home" }], SITE_URL)} />
    </div>
  );
}
