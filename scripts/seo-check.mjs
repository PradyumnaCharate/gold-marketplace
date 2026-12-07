// Fetches routes WITHOUT JavaScript (plain HTTP) and validates the server-rendered SEO output.
const BASE = process.env.BASE || "http://localhost:3100";
// Defaults describe the live shop; override for another shop: CATEGORY_SLUG, CATEGORY_NAME, NO_LOGO=1
const CAT = process.env.CATEGORY_SLUG || "chain", CATN = process.env.CATEGORY_NAME || "Chain", LOGO = !process.env.NO_LOGO;
const sfApi = async (path) => (await (await fetch(`${process.env.API_URL}/api/storefront${path}`, { headers: { "X-Shop-Key": process.env.SHOP_KEY } })).json());
const TOTAL = (await sfApi("/products?pageSize=1")).meta.total, NCATS = (await sfApi("/categories")).data.length;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const get = async (p) => { const r = await fetch(BASE + p, { redirect: "manual" }); return { status: r.status, text: await r.text(), headers: r.headers }; };
const meta = (html, re) => (html.match(re) || [])[1];
const lds = (html) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1].replace(/\\u003c/g, "<").replace(/\\u003e/g, ">").replace(/\\u0026/g, "&")));
const common = (html, p) => {
  ok(/<html lang="en-IN"/.test(html), `${p} lang`);
  ok(/<link rel="canonical" href="[^"]+"/.test(html), `${p} canonical`);
  ok(/property="og:title"/.test(html) && /property="og:description"/.test(html), `${p} og`);
  ok(/name="twitter:card" content="summary_large_image"/.test(html), `${p} twitter`);
  ok(/<meta name="description" content="[^"]{20,}/.test(html), `${p} description`);
  ok((html.match(/<h1[ >]/g) || []).length === 1, `${p} exactly one h1`);
  ok(!/<img(?![^>]*\balt=)/.test(html), `${p} every img has alt`);
  const types = lds(html).map((x) => x["@type"]);
  ok(types.includes("Organization") && types.includes("WebSite"), `${p} org+website ld`);
  return types;
};

let r = await get("/");
let types = common(r.text, "/");
ok(r.status === 200, "home 200");
ok(/Gold jewellery, priced at today/.test(r.text), "home h1 text in SSR");
const web = lds(r.text).find((x) => x["@type"] === "WebSite");
ok(web.potentialAction["@type"] === "SearchAction" && web.potentialAction.target.urlTemplate.endsWith("/shop?q={search_term_string}"), "SearchAction");
const org = lds(r.text).find((x) => x["@type"] === "Organization");
ok(org.name && org.url && (!LOGO || org.logo), "org fields");
ok(/Live gold rate/.test(r.text), "rate bar SSR");

r = await get("/shop");
types = common(r.text, "/shop");
ok(types.includes("BreadcrumbList") && types.includes("CollectionPage"), "shop ld");
const cp = lds(r.text).find((x) => x["@type"] === "CollectionPage");
ok(cp.mainEntity["@type"] === "ItemList" && cp.mainEntity.itemListElement.length === Math.min(24, TOTAL), "shop ItemList 24");
ok(meta(r.text, /<link rel="canonical" href="([^"]+)"/).endsWith("/shop"), "shop canonical clean");
ok(!/noindex/.test(r.text), "shop indexable");

if (TOTAL > 24) {
  r = await get("/shop?page=2");
  ok(meta(r.text, /<link rel="canonical" href="([^"]+)"/).endsWith("/shop?page=2"), "page 2 canonical self");
  ok(!/noindex/.test(r.text), "page 2 indexable");
}
for (const q of ["/shop?karat=22", "/shop?q=chain", "/shop?sort=price_asc", "/shop?minPrice=100&page=2"]) {
  r = await get(q);
  ok(/<meta name="robots" content="noindex, follow"/.test(r.text), `${q} noindex`);
  ok(meta(r.text, /<link rel="canonical" href="([^"]+)"/).endsWith("/shop"), `${q} canonical to clean listing`);
}
r = await get(`/c/${CAT}`);
types = common(r.text, `/c/${CAT}`);
ok(types.includes("BreadcrumbList") && types.includes("CollectionPage"), "category ld");
ok(meta(r.text, /<link rel="canonical" href="([^"]+)"/).endsWith(`/c/${CAT}`), "category canonical");
ok(new RegExp(`<h1[^>]*>${CATN}<`).test(r.text), "category h1");

// product
const prods = await (await fetch(`${process.env.API_URL}/api/storefront/products?pageSize=1`, { headers: { "X-Shop-Key": process.env.SHOP_KEY } })).json();
const slug = prods.data[0].slug;
const api = (await (await fetch(`${process.env.API_URL}/api/storefront/products/${slug}`, { headers: { "X-Shop-Key": process.env.SHOP_KEY } })).json()).data;
r = await get(`/p/${slug}`);
types = common(r.text, "/p");
ok(types.includes("Product") && types.includes("BreadcrumbList"), "product ld types");
const pr = lds(r.text).find((x) => x["@type"] === "Product");
ok(pr.name === api.title, "ld name");
ok(pr.offers.price === String(api.price / 100) && pr.offers.priceCurrency === "INR", `ld price ${pr.offers.price}`);
ok(pr.offers.availability === "https://schema.org/InStock", "availability");
ok(pr.offers.seller?.name && pr.offers.url.endsWith(`/p/${slug}`) && pr.offers.itemCondition.endsWith("NewCondition") && pr.sku, "offer fields");
ok(pr.material === "Gold" && pr.weight.unitCode === "GRM" && pr.weight.value === api.weightGrams, "material/weight");
ok(pr.additionalProperty.some((x) => x.name === "Karat" && x.value === api.customFields.karat) && pr.additionalProperty.some((x) => x.name === "Hallmark" && x.value === "BIS"), "additionalProperty");
ok(Array.isArray(pr.image) && pr.image.length >= 1, "image[]");
ok(!pr.aggregateRating, "no aggregateRating without reviews");
ok(/property="og:image" content="https?:\/\/[^"]+"/.test(r.text), "og:image product");
const priceText = "₹" + (api.price / 100).toLocaleString("en-IN");
ok(r.text.includes(priceText), `price ${priceText} in SSR html`);
for (const b of api.priceBreakdown) ok(r.text.includes(b.label), `breakdown ${b.label} in SSR`);
ok(/We deliver only in Pune/.test(r.text), "pune note SSR");
ok(!/credit|attribution/i.test(r.text), "no credit text");
ok(meta(r.text, /<link rel="canonical" href="([^"]+)"/).endsWith(`/p/${slug}`), "product canonical");

for (const p of ["/cart", "/checkout", "/login", "/register", "/verify-email", "/forgot-password", "/reset-password", "/account", "/wishlist"]) {
  r = await get(p);
  if (r.status === 404) continue; // feature switched off for this shop
  ok(/<meta name="robots" content="noindex/.test(r.text), `${p} noindex`);
  ok(lds(r.text).length === 0, `${p} has no JSON-LD`);
}
// robots, sitemaps, llms, manifest
r = await get("/robots.txt");
ok(/Disallow: \/login/.test(r.text) && /Disallow: \/orders/.test(r.text) && /Disallow: \/cart/.test(r.text) && /Disallow: \/checkout/.test(r.text) && /Disallow: \/account/.test(r.text) && /Disallow: \/api/.test(r.text) && /Disallow: \/\*\?/.test(r.text), "robots disallows");
const sm = meta(r.text, /Sitemap: (\S+)/);
ok(sm && sm.endsWith("/sitemap.xml"), "robots sitemap");
r = await get("/sitemap.xml");
ok(r.status === 200 && /<sitemapindex/.test(r.text), "sitemap index");
const chunks = [...r.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
ok(chunks.length >= 1, "chunks listed");
let urls = [];
for (const c of chunks) {
  const x = await fetch(c.replace(/^https?:\/\/[^/]+/, BASE));
  ok(x.status === 200, `chunk ${c}`);
  const t = await x.text();
  const u = [...t.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  ok(u.length <= 1000, "chunk <=1000");
  ok(/<lastmod>/.test(t), "lastmod present");
  urls.push(...u);
}
// content pages (contentPages) and /try-at-home (homeTry) are part of the sitemap when the shop has those modules
const shopInfo = (await sfApi("/shop")).data;
const pageRows = shopInfo.entitlements?.contentPages ? (await sfApi("/pages")).data || [] : [];
const EXTRA = pageRows.filter((p) => p.sitemap?.include !== false && !p.noindex).length + (shopInfo.entitlements?.homeTry ? 1 : 0);
ok(urls.length === 1 + 1 + NCATS + TOTAL + EXTRA, `sitemap url count ${urls.length} (expected ${1 + 1 + NCATS + TOTAL + EXTRA})`);
let bad = 0;
for (const u of urls) { const x = await fetch(u.replace(/^https?:\/\/[^/]+/, BASE)); if (x.status !== 200) { bad++; console.log("bad url", u, x.status); } }
ok(bad === 0, "every sitemap URL returns 200");
for (const p of ["/llms.txt", "/llms-full.txt"]) {
  r = await get(p);
  ok(r.status === 200 && /markdown|text/.test(r.headers.get("content-type")), `${p} 200`);
  ok(/## How pricing works/.test(r.text) && /We currently deliver only in Pune/.test(r.text) && new RegExp(`\\[${CATN}\\]\\(.*\\/c\\/${CAT}\\)`).test(r.text) && /## Products/.test(r.text), `${p} sections`);
  ok((r.text.match(/^- \[.*\]\(.*\/p\//gm) || []).length === TOTAL, `${p} ${TOTAL} products (${(r.text.match(/^- \[.*\]\(.*\/p\//gm) || []).length})`);
  ok(/22K/.test(r.text) && /₹/.test(r.text), `${p} price+karat`);
}
ok(/Price breakdown:/.test((await get("/llms-full.txt")).text), "full has breakdown");
r = await get("/manifest.webmanifest");
const mf = JSON.parse(r.text);
ok(mf.name && mf.start_url === "/" && (!LOGO || mf.icons.length), "manifest");
if (LOGO) ok(/<link rel="icon"/.test((await get("/")).text), "favicon link");
console.log(`passed ${pass}, failed ${fail}`);
process.exit(fail ? 1 : 0);
