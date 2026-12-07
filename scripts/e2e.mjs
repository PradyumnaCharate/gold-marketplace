// Playwright checks against the running app (npm start) and the live API. Usage: node scripts/e2e.mjs [shotsDir]
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.env.BASE || "http://localhost:3100";
const SHOTS = process.argv[2] || "./shots";
fs.mkdirSync(SHOTS, { recursive: true });
const env = process.env.SHOP_KEY ? { API_URL: process.env.API_URL, SHOP_KEY: process.env.SHOP_KEY } : Object.fromEntries(fs.readFileSync(".env.local", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const api = async (path) => (await (await fetch(`${env.API_URL}/api/storefront${path}`, { headers: { "X-Shop-Key": env.SHOP_KEY } })).json()).data;
// Counts and slugs default to the live shop; override for another shop (scratch stack): PRICE_MIN/PRICE_MAX (rupees), PRODUCT_SLUG, SEARCH_TERM
const PRICE_MIN = process.env.PRICE_MIN || "20000", PRICE_MAX = process.env.PRICE_MAX || "25000", SEARCH = process.env.SEARCH_TERM || "chain";
const ALL = await api("/products?pageSize=100");
const TOTAL = ALL.length;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const errors = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
page.on("console", (m) => { if (m.type() === "error" && !/\/(c|p)\/nope/.test(page.url())) errors.push(`${page.url()} ${m.text()}`); });
page.on("response", (r) => { if (r.status() >= 400 && !/\/(c|p)\/nope/.test(r.url())) errors.push(`HTTP ${r.status()} ${r.url()}`); });
page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message}`));
const count = async () => Number(await page.locator(".cnt").textContent());
const pieces = async () => Number((await page.locator('[role=status]:has-text("piece")').first().textContent()).match(/\d+/)[0]);
const cardTitles = async () => page.locator(".card h3 a").allTextContents();

// home
await page.goto(BASE + "/", { waitUntil: "load" });
ok((await page.locator("h1").count()) === 1, "one h1 on home");
ok(/Live gold rate/.test(await page.locator(".rate").textContent()), "rate bar");
ok(!/credit|source|api/i.test(await page.locator(".rate").textContent()), "no attribution in rate bar");
const cats = await api("/categories");
for (const c of cats) ok((await page.locator(`.mainnav a[href="/c/${c.slug}"]`).count()) >= 1, `nav (bar and More panel) ${c.slug}`);
await page.screenshot({ path: `${SHOTS}/home-1280.png`, fullPage: true });

// listing
await page.goto(BASE + "/shop", { waitUntil: "load" });
ok((await pieces()) === TOTAL, `${TOTAL} pieces`);
ok((await cardTitles()).length === Math.min(24, TOTAL), "24 per page (or all of them)");
await page.locator(".fside input[type=checkbox]").first().check();
await page.waitForURL(/karat=\d+/);
const kv = Number(new URL(page.url()).searchParams.get("karat"));
ok((await pieces()) === ALL.filter((p) => p.customFields?.karat === kv).length, `karat ${kv} total`);
await page.locator(".fside input[type=checkbox]").first().uncheck();
await page.waitForURL((u) => !u.search.includes("karat"));
// price
await page.fill("#side-minPrice", PRICE_MIN); await page.fill("#side-maxPrice", PRICE_MAX); await page.keyboard.press("Enter");
await page.waitForURL(new RegExp(`minPrice=${PRICE_MIN}`));
await page.waitForTimeout(500);
let all = (await api("/products?pageSize=100")).filter((p) => p.fromPriceMinor >= PRICE_MIN * 100 && p.fromPriceMinor <= PRICE_MAX * 100);
ok((await pieces()) === all.length && all.length > 0, `price filter count ${await pieces()} vs ${all.length}`);
ok((await page.locator(".tags a").count()) === 1, "price tag shown");
await page.screenshot({ path: `${SHOTS}/shop-price-filter.png` });
await page.locator(".tags a").click();
await page.waitForURL((u) => !u.search.includes("minPrice"));
// weight
await page.fill("#side-minWeight", "5"); await page.fill("#side-maxWeight", "10"); await page.keyboard.press("Enter");
await page.waitForURL(/minWeight=5/);
await page.waitForTimeout(500);
const wt = (await api("/products?minWeight=5&maxWeight=10&pageSize=1")); void wt;
const wtTotal = (await (await fetch(`${env.API_URL}/api/storefront/products?minWeight=5&maxWeight=10&pageSize=1`, { headers: { "X-Shop-Key": env.SHOP_KEY } })).json()).meta.total;
ok((await pieces()) === wtTotal && wtTotal > 0, `weight filter ${await pieces()} vs ${wtTotal}`);
await page.goto(BASE + "/shop?sort=price_asc", { waitUntil: "load" });
const t1 = await cardTitles();
const sorted = (await api("/products?pageSize=100")).filter((p) => p.fromPriceMinor !== null).sort((a, b) => a.fromPriceMinor - b.fromPriceMinor);
ok(t1[0] === sorted[0].title, `price_asc first ${t1[0]} vs ${sorted[0].title}`);
await page.goto(BASE + "/shop?sort=price_desc", { waitUntil: "load" });
ok((await cardTitles())[0] === sorted[sorted.length - 1].title, "price_desc first");
await page.goto(BASE + "/shop?sort=title", { waitUntil: "load" });
const tt = await cardTitles(); ok(tt[0].toLowerCase() <= tt[1].toLowerCase(), "title sort");
await page.selectOption("#sort-select", "price_desc"); await page.waitForURL(/sort=price_desc/);
// empty state + clear
await page.goto(BASE + "/shop?minPrice=900000000", { waitUntil: "load" });
ok(await page.locator("text=Nothing matches these filters").waitFor({ timeout: 8000 }).then(() => true, () => false), "empty state");
await page.locator(".empty button").click(); await page.waitForURL(BASE + "/shop");
// pagination
if (TOTAL > 24) {
  await page.goto(BASE + "/shop?page=2", { waitUntil: "load" });
  ok((await page.locator(".pager [aria-current=page]").textContent()) === "2", "page 2");
}
// search
await page.goto(BASE + "/shop", { waitUntil: "load" });
await page.click('button[aria-label=Search]'); await page.fill("#site-search", SEARCH); await page.keyboard.press("Enter");
await page.waitForURL(new RegExp(`q=${SEARCH}`)); await page.waitForTimeout(400);
ok((await pieces()) > 0 && (await pieces()) < TOTAL, "search results");
// each category
for (const c of cats) {
  await page.goto(`${BASE}/c/${c.slug}`, { waitUntil: "load" });
  const total = (await (await fetch(`${env.API_URL}/api/storefront/products?categorySlug=${c.slug}&pageSize=1`, { headers: { "X-Shop-Key": env.SHOP_KEY } })).json()).meta.total;
  ok((await pieces()) === total, `category ${c.slug} ${await pieces()} vs ${total}`);
  ok((await page.locator("h1").textContent()) === c.name, `h1 ${c.slug}`);
}
ok((await page.goto(BASE + "/c/nope")).status() === 404, "unknown category 404");
ok((await page.goto(BASE + "/p/nope")).status() === 404, "unknown product 404");
await page.screenshot({ path: `${SHOTS}/404.png` });

// product
const slug = process.env.PRODUCT_SLUG || "j-tops";
const prod = await api(`/products/${slug}`);
await page.goto(`${BASE}/p/${slug}`, { waitUntil: "load" });
const rows = await page.locator("table[aria-label='Price breakdown'] tr").allTextContents();
ok(rows.length === prod.priceBreakdown.length, "breakdown rows");
const fmt = (m) => { const a = Math.abs(m); return (m < 0 ? "-" : "") + "₹" + (a % 100 === 0 ? (a / 100).toLocaleString("en-IN") : (a / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })); };
prod.priceBreakdown.forEach((b, i) => ok(rows[i] === b.label + fmt(b.amountMinor), `row ${rows[i]} vs ${b.label}${fmt(b.amountMinor)}`));
ok((await page.locator(".big").textContent()).trim() === fmt(prod.price), "big price");
ok(/We deliver only in Pune/.test(await page.locator("main").textContent()), "pune note");
await page.screenshot({ path: `${SHOTS}/product-1280.png`, fullPage: true });
// cart
ok((await count()) === 0, "cart starts empty");
await page.locator("main .btns button.btn").click();
await page.waitForSelector(".toast");
ok((await count()) === 1, "count 1 after add");
const cookies = await ctx.cookies();
ok(cookies.filter((c) => c.name.startsWith("gf_cart")).every((c) => c.httpOnly && c.sameSite === "Lax"), "cart cookies httpOnly Lax");
await page.goto(`${BASE}/cart`, { waitUntil: "load" });
await page.waitForSelector(".li");
ok((await page.locator(".li").count()) === 1, "one line");
await page.locator(".li summary").click();
const crow = await page.locator(".li table tr").allTextContents();
ok(crow.length === prod.priceBreakdown.length, "line breakdown");
await page.locator('button[aria-label^="More"]').click(); await page.waitForTimeout(800);
const q = await page.locator(".qty span").textContent();
console.log("qty after +:", q.trim(), "toast:", await page.locator(".toast").textContent().catch(() => null));
ok(Number(q) >= 1, "qty valid");
await page.screenshot({ path: `${SHOTS}/cart-1280.png`, fullPage: true });
await page.fill("#city", "Mumbai"); await page.click("button:has-text('Check')"); await page.waitForSelector(".msg");
ok((await page.locator(".msg").textContent()) === "We currently deliver only in Pune.", "Mumbai refused: " + (await page.locator(".msg").textContent()));
await page.fill("#city", "Pune"); await page.click("button:has-text('Check')"); await page.waitForSelector(".msg.ok");
ok(/We deliver to Pune/.test(await page.locator(".msg").textContent()), "Pune ok");
await page.screenshot({ path: `${SHOTS}/cart-delivery.png`, fullPage: true });
await page.click("text=Continue to checkout"); await page.waitForURL(/checkout/);
ok(await page.locator("h1:has-text('Checkout')").isVisible(), "checkout page opens");
await page.goto(`${BASE}/cart`, { waitUntil: "load" });
await page.click("button:has-text('Remove')"); await page.waitForSelector("text=Your cart is empty");
ok((await count()) === 0, "count 0 after remove");

// responsive + overflow
for (const w of [360, 390, 768, 1024, 1280]) {
  const c2 = await browser.newContext({ viewport: { width: w, height: 800 } });
  const p2 = await c2.newPage();
  p2.on("console", (m) => { if (m.type() === "error") errors.push(`w${w} ${p2.url()} ${m.text()}`); });
  for (const path of ["/", "/shop", `/c/${cats[0].slug}`, `/p/${slug}`, "/cart"]) {
    await p2.goto(BASE + path, { waitUntil: "load" });
    const o = await p2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(o <= 0, `overflow ${o}px at ${w} ${path}`);
    if (path === "/" || path.startsWith("/p/") || path === "/shop") await p2.screenshot({ path: `${SHOTS}/${path === "/" ? "home" : path.startsWith("/p/") ? "product" : "shop"}-${w}.png`, fullPage: true });
  }
  if (w < 700) {
    await p2.goto(BASE + "/shop", { waitUntil: "load" });
    await p2.click('button.fopen'); await p2.waitForSelector("#fsheet[open]");
    await p2.screenshot({ path: `${SHOTS}/filters-sheet-${w}.png` });
    await p2.locator("#fsheet input[type=checkbox]").first().check(); await p2.waitForURL(/karat=\d+/);
    await p2.click("#fsheet >> text=Show results");
    await p2.click("button[aria-label=Menu]"); ok(await p2.locator("#nav.open").isVisible(), "mobile menu opens");
    await p2.screenshot({ path: `${SHOTS}/menu-${w}.png` });
  }
  await c2.close();
}
// keyboard
const kp = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
await kp.goto(BASE + "/", { waitUntil: "load" });
await kp.keyboard.press("Tab");
ok((await kp.evaluate(() => document.activeElement?.textContent)) === "Skip to content", "skip link first");
await kp.keyboard.press("Enter");
let seen = [];
for (let i = 0; i < 6; i++) { await kp.keyboard.press("Tab"); seen.push(await kp.evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent?.trim())); }
ok(seen.length === 6 && seen.every(Boolean), "tab order reachable " + seen.join("|"));
const ol = await kp.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
ok(ol !== "none", "visible focus outline");
// gallery keyboard
await kp.goto(BASE + `/p/${slug}`, { waitUntil: "load" });
await kp.click("button[aria-label='Zoom in']"); ok(await kp.locator(".main.zoomed").count() === 1, "zoom toggles");

console.log("console errors:", errors.length, errors.slice(0, 5));
console.log(`passed ${pass}, failed ${fail}`);
await browser.close();
process.exit(fail || errors.length ? 1 : 0);
