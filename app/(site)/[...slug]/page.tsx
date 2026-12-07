import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import Image from "next/image";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { JsonLd } from "@/components/JsonLd";
import { getShop } from "@/lib/catalog";
import { SITE_URL } from "@/lib/env";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";
import { resolvePage } from "@/lib/pages";

export const revalidate = 60;

type Props = { params: Promise<{ slug: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const r = await resolvePage(slug);
  if (!r || !("page" in r)) return { title: "Page not found", robots: { index: false, follow: false } };
  return pageMetadata(r.page, SITE_URL, (await getShop()).name);
}

/** Content pages from the backend (`GET /pages/resolve`). Unknown path, draft page or shop without the contentPages entitlement: 404. An old path: 301. */
export default async function ContentPage({ params }: Props) {
  const { slug } = await params;
  const r = await resolvePage(slug);
  if (!r) notFound();
  if ("redirect" in r) permanentRedirect(r.redirect.to);
  const { page } = r;
  // /About and /about/ are the same page: send every spelling to the stored path
  if (`/${slug.join("/")}` !== page.path) permanentRedirect(page.path);
  const crumbs = page.breadcrumbs.map((b, i, a) => (i === a.length - 1 ? { name: b.name } : { name: b.name, href: b.path }));
  return (
    <div className="wrap">
      <Breadcrumbs items={crumbs} />
      <article className="page" lang={page.language || undefined}>
        <h1 style={{ fontSize: "clamp(1.9rem,4vw,2.9rem)" }}>{page.title}</h1>
        {page.excerpt && <p className="lede">{page.excerpt}</p>}
        {page.featuredImage?.url && (
          <figure className="pfig">
            <Image src={page.featuredImage.url} alt={page.featuredImage.alt || ""} width={page.featuredImage.width || 1200} height={page.featuredImage.height || 630} sizes="(min-width:800px) 760px, 100vw" priority style={{ width: "100%", height: "auto" }} />
          </figure>
        )}
        <div className="rich prose" dangerouslySetInnerHTML={{ __html: page.contentHtml }} />
      </article>
      {pageJsonLd(page, SITE_URL).map((d, i) => (
        <JsonLd key={i} data={d} />
      ))}
    </div>
  );
}
