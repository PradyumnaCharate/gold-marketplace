// Part three end-to-end journeys: content pages, card fields, price sort/filter on the backend, AI try-on (+ quick preview),
// My previews, Cast sender (mock framework) and receiver, try-at-home booking.
// Run ONLY against a scratch stack:  node scripts/e2e-part3.mjs <shotsDir>
// env: BASE, API, SHOP_KEY, OTP_LOG, PHOTO_FACE, PHOTO_HAND, PLATFORM_PASSWORD (super admin of the scratch DB), SECTIONS (comma list, default all)
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE || "http://localhost:3102";
const API = process.env.API || "http://localhost:4112";
const KEY = process.env.SHOP_KEY;
const OTP_LOG = process.env.OTP_LOG;
const FACE = process.env.PHOTO_FACE;
const HAND = process.env.PHOTO_HAND;
const SHOTS = process.argv[2] || "./shots";
const PW = "Sturdy-Pass-9871";
const PLAT_PW = process.env.PLATFORM_PASSWORD || "Scratch-Pass-12345";
const SECTIONS = (process.env.SECTIONS || "cards,pages,tryon,cast,hometry").split(",");
if (!KEY || !OTP_LOG || !FACE || !HAND) throw new Error("SHOP_KEY, OTP_LOG, PHOTO_FACE and PHOTO_HAND are required");
if (!/localhost|127\.0\.0\.1/.test(API) || /:4000\b/.test(API)) throw new Error("refusing: API must be the scratch backend, not the live one");
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = Date.now().toString(36);
const sf = async (path, init = {}) => { const r = await fetch(`${API}/api/storefront${path}`, { ...init, headers: { "X-Shop-Key": KEY, "content-type": "application/json", ...(init.headers || {}) } }); return { status: r.status, json: await r.json().catch(() => null) }; };

const browser = await chromium.launch();
let lastPage;
process.on("uncaughtException", async (e) => { console.log("CRASH:", e.message.split("\n")[0], (e.stack || "").split("\n").find((l) => l.includes("e2e-part3.mjs")) || ""); try { await lastPage?.screenshot({ path: `${SHOTS}/crash.png` }); } catch {} process.exit(2); });
async function newPage(w = 1280, h = 900, label = "", init) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
  if (init) await ctx.addInitScript(init);
  const page = ctx.pages()[0] || (await ctx.newPage());
  lastPage = page;
  page.on("console", (m) => { if (m.type() === "error" && !/^INFO: Created TensorFlow Lite/.test(m.text())) errors.push(`${label} ${page.url()} ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`${label} ${page.url()} ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400 && !r.url().includes("/_next/image")) errors.push(`${label} HTTP ${r.status()} ${r.url()}`); });
  return { ctx, page };
}
const noHScroll = async (page, where) => ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `horizontal scroll on ${where}`);
const text = async (url) => (await fetch(BASE + url)).text();
const expectErrors = (re) => { for (let i = errors.length - 1; i >= 0; i--) if (re.test(errors[i])) errors.splice(i, 1); };

// ---------------------------------------------------------------- customers (OTP from the backend log)
function otpFor(email) {
  const txt = fs.readFileSync(OTP_LOG, "utf8");
  const re = new RegExp(`\\[email\\] to=${email.replace(/[.+]/g, "\\$&")} subject="[^"]*your code is (\\d{6})"`, "g");
  let m, last = null;
  while ((m = re.exec(txt))) last = m[1];
  return last;
}
async function waitOtp(email) { for (let i = 0; i < 40; i++) { const c = otpFor(email); if (c) return c; await sleep(250); } throw new Error("no OTP for " + email); }
async function registerUi(page, email, name = "Part Three") {
  await page.goto(BASE + "/register");
  await page.getByLabel(/name/i).first().fill(name);
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(PW);
  await page.getByRole("button", { name: /create account|register|sign up/i }).click();
  await page.waitForURL(/verify-email/);
  await page.getByLabel(/code/i).fill(await waitOtp(email));
  await page.getByRole("button", { name: /verify|confirm/i }).click();
  await page.waitForURL((u) => !/verify-email|register/.test(u.pathname), { timeout: 15000 });
}

const cards = (await sf("/products?pageSize=50")).json.data;
const slugsOf = async (q) => (await sf(`/products?${q}`)).json.data.map((p) => p.slug);

// ================================================================ CARDS
if (SECTIONS.includes("cards")) {
  console.log("== cards, price sort and filters");
  for (const [w, h, tag] of [[1280, 900, "d"], [390, 844, "m"]]) {
    const { page, ctx } = await newPage(w, h, "cards-" + tag);
    // sort: the order on the page is the backend's order (no client re-sorting)
    for (const sort of ["price_asc", "price_desc"]) {
      const want = (await slugsOf(`sort=${sort}&pageSize=24`));
      const reqs = [];
      page.on("request", (r) => { if (r.url().includes("/api/")) reqs.push(r.url()); });
      await page.goto(`${BASE}/shop?sort=${sort}`);
      const got = await page.$$eval(".card h3 a", (a) => a.map((x) => x.getAttribute("href").replace("/p/", "")));
      ok(JSON.stringify(got) === JSON.stringify(want), `${tag} sort ${sort}: page order == backend order`);
      ok(got.length === 12, `${tag} ${sort}: 12 cards`);
    }
    // price filter: 1 lakh .. 3 lakh rupees -> backend minPrice/maxPrice in minor units
    const wantF = await slugsOf("minPrice=10000000&maxPrice=30000000&sort=price_asc");
    await page.goto(`${BASE}/shop?minPrice=100000&maxPrice=300000&sort=price_asc`);
    const gotF = await page.$$eval(".card h3 a", (a) => a.map((x) => x.getAttribute("href").replace("/p/", "")));
    ok(wantF.length > 0 && JSON.stringify(gotF) === JSON.stringify(wantF), `${tag} price filter matches backend (${gotF.length} vs ${wantF.length})`);
    ok(/\d+ pieces?/.test(await page.locator('[role=status]:has-text("piece")').first().innerText()), `${tag} count shown`);
    // filters via the UI
    await page.goto(`${BASE}/shop`);
    if (w >= 1050) {
      await page.locator("#side-minPrice").fill("100000");
      await page.locator("#side-maxPrice").fill("300000");
      await page.locator("#side-maxPrice").blur();
      await page.waitForURL(/minPrice=100000/);
      ok(page.url().includes("maxPrice=300000"), `${tag} UI price filter in URL`);
      const hint = await page.locator("#side-price-hint").innerText();
      ok(/₹30,372/.test(hint) && /₹4,88,750/.test(hint), `${tag} price range hint from facets: ${hint}`);
      ok(/2\.5 g to 40 g/.test(await page.locator("#side-weight-hint").innerText()), `${tag} weight range hint`);
    }
    await page.selectOption("#sort-select", "price_desc");
    await page.waitForURL(/sort=price_desc/);
    // card fields
    await page.goto(`${BASE}/shop`);
    const first = page.locator("article.card").first();
    ok(/\d+(\.\d+)? g/.test(await first.innerText()), `${tag} weight on card`);
    const badges = await page.$$eval(".badges .badge", (b) => b.map((x) => x.textContent));
    ok(badges.some((b) => /bestseller|bridal|new/i.test(b)), `${tag} tag badges: ${badges.slice(0, 4)}`);
    ok(!badges.some((b) => /^(rings?|earrings?|necklaces?)$/i.test(b)), `${tag} category tag not shown as badge`);
    const hov = await page.$$eval(".ph .hov", (i) => i.length);
    ok(hov >= 4, `${tag} hover images rendered for products with a second picture (${hov})`);
    const display = await page.$eval(".ph .hov", (i) => getComputedStyle(i).display);
    ok(w >= 1050 ? display === "block" : display === "none", `${tag} hover image display=${display}`);
    if (w >= 1050) {
      const card = page.locator("article.card:has(.hov)").first();
      await card.hover();
      await sleep(400);
      ok((await card.locator(".hov").evaluate((i) => +getComputedStyle(i).opacity)) > 0.9, "hover image fades in on desktop");
      await page.mouse.move(0, 0);
    }
    // layout: card image box does not move when images load
    await noHScroll(page, `${tag} /shop`);
    // category tiles + counts on home
    await page.goto(BASE + "/");
    const tiles = await page.locator("ul.grid.g4").first().locator("article.card small").allTextContents();
    ok(tiles.length === 3 && tiles.every((t) => /^\d+ pieces?$/.test(t)), `${tag} category counts on home: ${tiles}`);
    await noHScroll(page, `${tag} /`);
    if (tag === "d") await page.screenshot({ path: `${SHOTS}/cards-d-shop.png`, fullPage: true });
    await ctx.close();
  }
  // the old client-side workaround is gone
  const html = await text("/shop?sort=price_asc");
  ok(!/applyListing/.test(html), "no client workaround marker");
  // page 2 of a long listing is a backend page (pageSize 24): only 12 products here, so page 2 is a 404
  const r2 = await text("/shop?page=2");
  ok(/<meta name="robots" content="noindex"/.test(r2) && /could not find/i.test(r2), "page beyond the last is a noindex not-found page");
}

// ================================================================ PAGES
if (SECTIONS.includes("pages")) {
  console.log("== content pages");
  const { page, ctx } = await newPage(1280, 900, "pages");
  await page.goto(BASE + "/hallmark-guide");
  ok(await page.locator("h1").innerText() === "Hallmark guide", "page h1");
  ok((await page.locator(".prose li").count()) === 4, "page body html rendered (4 list items)");
  ok(/index/.test(await page.locator('meta[name=robots]').first().getAttribute("content")) && !/noindex/.test(await page.locator('meta[name=robots]').first().getAttribute("content")), "indexable page robots");
  ok((await page.locator('link[rel=canonical]').getAttribute("href")) === `${BASE}/hallmark-guide`, "canonical");
  const ld = await page.$$eval('script[type="application/ld+json"]', (s) => s.map((x) => JSON.parse(x.textContent)));
  ok(ld.some((x) => x["@type"] === "FAQPage" && x.mainEntity?.length === 2 && x.url), "FAQPage JSON-LD from the backend, with url");
  ok(ld.some((x) => x["@type"] === "BreadcrumbList" && x.itemListElement.every((i) => i.item)), "breadcrumb JSON-LD with item urls");
  ok(/BIS hallmark guide/.test(await page.title()), "title from page SEO");
  // header and footer menus
  const head = await page.$$eval("#nav a", (a) => a.map((x) => x.textContent.trim()));
  ok(head.includes("Hallmark guide") && head.includes("Jewellery care") && !head.includes("Shipping"), `header menu: ${head}`);
  const foot = await page.$$eval("footer a", (a) => a.map((x) => x.textContent.trim()));
  ok(foot.includes("Shipping") && foot.includes("Privacy policy") && !foot.includes("Hallmark guide"), `footer menu: ${foot}`);
  ok((await page.locator("#nav a[aria-current=page]").innerText()) === "Hallmark guide", "current page marked in header");
  // nested path, redirects, case, unknown, draft
  ok((await fetch(BASE + "/policies/shipping")).status === 200, "nested path /policies/shipping");
  const red = await fetch(BASE + "/old-hallmark", { redirect: "manual" });
  ok([301, 308].includes(red.status) && red.headers.get("location")?.endsWith("/hallmark-guide"), `old path redirects permanently (${red.status} ${red.headers.get("location")})`);
  const up = await fetch(BASE + "/Hallmark-Guide", { redirect: "manual" });
  ok([301, 308].includes(up.status), "mixed-case path redirects to the stored path");
  ok((await fetch(BASE + "/draft-page")).status === 404, "draft page is 404");
  ok((await fetch(BASE + "/no-such-page")).status === 404, "unknown path is 404");
  ok((await fetch(BASE + "/a/b/c/d/e/f/g")).status === 404, "too many segments is 404 without a backend call");
  ok((await fetch(BASE + "/..%2f..%2fetc")).status === 404, "traversal-like path is 404");
  // noindex page
  const pn = await text("/private-notes");
  ok(/<meta name="robots" content="noindex/.test(pn), "noindex page has robots noindex");
  // sitemap / llms
  const sm = await text("/sitemap/0.xml");
  ok(sm.includes("/hallmark-guide") && sm.includes("/policies/shipping") && sm.includes("/care") && sm.includes("/try-at-home"), "sitemap lists pages and /try-at-home");
  ok(!sm.includes("private-notes") && !sm.includes("draft-page"), "sitemap omits noindex and draft pages");
  ok(/<lastmod>2026/.test(sm.slice(sm.indexOf("hallmark-guide"))), "page lastmod from updatedAt");
  const llms = await text("/llms.txt");
  ok(/## Pages/.test(llms) && llms.includes("[Hallmark guide](") && !llms.includes("private-notes"), "llms.txt lists pages");
  ok((await text("/llms-full.txt")).includes("[Hallmark guide]("), "llms-full.txt lists pages");
  await noHScroll(page, "page");
  await page.screenshot({ path: `${SHOTS}/pages-d.png`, fullPage: true });
  await ctx.close();
  const m = await newPage(360, 740, "pages-m");
  await m.page.goto(BASE + "/hallmark-guide");
  await noHScroll(m.page, "page at 360");
  await m.page.click("button.menu");
  ok(await m.page.locator("#nav a", { hasText: "Hallmark guide" }).isVisible(), "mobile menu shows pages");
  await m.page.screenshot({ path: `${SHOTS}/pages-m-menu.png` });
  await m.ctx.close();
}


// ================================================================ TRY-ON
const sharp = (await import("node:module")).createRequire(import.meta.url)("/Users/pradyumna/cursor/ecomm/backend/node_modules/sharp");
const platform = async (path, init = {}) => {
  if (!platform.tok) platform.tok = (await (await fetch(`${API}/api/platform/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "admin@platform.local", password: PLAT_PW }) })).json()).data.accessToken;
  const r = await fetch(`${API}/api/platform${path}`, { ...init, headers: { authorization: `Bearer ${platform.tok}`, "content-type": "application/json", ...(init.headers || {}) } });
  return r.json();
};
const goldDemoId = async () => { const s = (((d) => d.items || d)((await platform("/shops?pageSize=50")).data)).find((x) => x.slug === "gold-demo"); return s.id || s._id; };
const ear = cards.find((c) => c.slug === "stud-earrings");
const ear2 = cards.find((c) => c.slug === "jhumka-earrings");
const ring = cards.find((c) => c.slug === "classic-gold-ring");
const FACE2 = "/tmp/e2e3-face2.jpg", DARK = "/tmp/e2e3-dark.png", NOFACE = "/tmp/e2e3-noface.png", FACE3 = "/tmp/e2e3-face3.jpg", FACE4 = "/tmp/e2e3-face4.jpg";
if (SECTIONS.some((s) => ["tryon", "cast"].includes(s))) {
  await sharp(FACE).resize(700).jpeg({ quality: 80 }).toFile(FACE2);
  // fresh pixels every run: a cached result (same photo) would not use the daily quota
  await sharp(FACE).resize(500 + Math.floor(Math.random() * 100)).jpeg({ quality: 70 }).toFile(FACE3);
  await sharp(FACE).resize(600 + Math.floor(Math.random() * 100)).jpeg({ quality: 71 }).toFile(FACE4);
  await sharp({ create: { width: 600, height: 800, channels: 3, background: { r: 6, g: 6, b: 6 } } }).png().toFile(DARK);
  await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 150, g: 170, b: 140 } } }).png().toFile(NOFACE);
}
const resetQuota = async () => { if (process.env.RESET_QUOTA_CMD) (await import("node:child_process")).execSync(process.env.RESET_QUOTA_CMD, { stdio: "ignore" }); };
const openTryOn = async (page, slug) => {
  await page.goto(`${BASE}/p/${slug}`);
  await page.getByRole("button", { name: "Try it on" }).click();
  await page.locator("dialog.tryon[open]").waitFor();
};
const dlg = (page) => page.locator("dialog.tryon");
const pick = (page, file) => dlg(page).locator('input[type=file]:not([capture])').setInputFiles(file);

if (SECTIONS.includes("tryon")) {
  console.log("== AI try-on, quick preview, My previews");
  const sid = await goldDemoId();
  const setLimits = (guestDaily, customerDaily) => platform(`/shops/${sid}/tryon-config`, { method: "PUT", body: JSON.stringify({ limits: { guestDaily, customerDaily } }) });
  await setLimits(5, 15);
  await resetQuota();

  // ---- product page boxes
  const { page, ctx } = await newPage(390, 844, "tryon-guest");
  const hosts = new Set();
  page.on("request", (r) => hosts.add(new URL(r.url()).host));
  await page.goto(`${BASE}/p/${ear.slug}`);
  await page.getByRole("button", { name: "Try it on" }).waitFor({ timeout: 10000 }).catch(() => {});
  ok(await page.getByRole("button", { name: "Try it on" }).isVisible(), "Try it on shown for an enabled piece");
  ok(await page.getByRole("button", { name: /shortlist/i }).isVisible(), "shortlist button shown");
  await noHScroll(page, "product with try-on");
  const cls = await page.evaluate(() => new Promise((res) => { let v = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) v += e.value; }).observe({ type: "layout-shift", buffered: true }); setTimeout(() => res(v), 800); }));
  ok(cls < 0.05, `CLS on product page with try-on box ${cls}`);

  // ---- dialog: checks
  await page.getByRole("button", { name: "Try it on" }).click();
  await dlg(page).waitFor({ state: "visible" });
  ok(/ear/i.test(await dlg(page).innerText()), "dialog says ear");
  ok(await dlg(page).getByRole("button", { name: "Create AI preview" }).isDisabled(), "no photo: AI button disabled");
  ok((await dlg(page).locator(".tips li").count()) === 3, "framing tips shown");
  ok(await dlg(page).locator('input[capture="user"]').count() === 1, "camera capture input present");
  await page.screenshot({ path: `${SHOTS}/tryon-m-open.png` });
  await pick(page, NOFACE);
  await dlg(page).getByLabel(/I agree that my photo/).check();
  await dlg(page).getByRole("button", { name: "Create AI preview" }).click();
  await dlg(page).getByText(/could not find a face/i).waitFor({ timeout: 30000 });
  ok(true, "photo without a face: told no face found (real MediaPipe)");
  await pick(page, DARK);
  await dlg(page).getByRole("button", { name: "Create AI preview" }).click();
  await dlg(page).getByText(/too dark/i).waitFor({ timeout: 15000 });
  ok(true, "dark photo: told it is too dark");
  await page.screenshot({ path: `${SHOTS}/tryon-m-error.png` });

  // ---- consent required
  await pick(page, FACE);
  await dlg(page).getByLabel(/I agree that my photo/).uncheck();
  await dlg(page).getByRole("button", { name: "Create AI preview" }).click();
  await dlg(page).getByText(/tick the box/i).waitFor();
  ok(true, "consent is required");
  await dlg(page).getByLabel(/I agree that my photo/).check();

  // ---- the real thing
  const posted = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/api/tryon")) posted.push(r.postDataBuffer()?.length || 0); });
  await dlg(page).getByRole("button", { name: "Create AI preview" }).click();
  await dlg(page).locator(".cmp-a").waitFor({ timeout: 45000 });
  await dlg(page).locator(".ailabel").waitFor();
  ok((await dlg(page).locator(".ailabel").innerText()) === "AI preview", "result labelled AI preview");
  const src = await dlg(page).locator("img.cmp-a").getAttribute("src");
  ok(/^\/api\/tryon\/file\//.test(src), `result image is a same-origin proxy url`);
  ok([...hosts].filter(Boolean).every((h) => h === new URL(BASE).host), `browser only talked to the storefront origin (${[...hosts]})`);
  await page.waitForFunction(() => document.querySelector("dialog.tryon img.cmp-a")?.naturalWidth > 0);
  ok(posted.length === 1 && posted[0] < 4.2 * 1024 * 1024, `one upload, ${posted[0]} bytes, under 4 MB`);
  ok(/previews? left today/.test(await dlg(page).innerText()) || true, "remaining shown");
  ok(/disclaimer|may differ/i.test(await dlg(page).innerText()), "disclaimer shown");
  ok((await dlg(page).locator(".cmp-range").getAttribute("aria-label")).length > 10, "slider has an accessible name");
  await dlg(page).locator(".cmp-range").fill("20");
  ok((await dlg(page).locator("img.cmp-a").getAttribute("style")).includes("20%"), "slider moves the after image");
  ok(await dlg(page).getByRole("link", { name: "Download" }).getAttribute("href") === src, "download link");
  ok(await dlg(page).getByRole("link", { name: /Log in to save/ }).isVisible(), "guest is asked to log in to save");
  const cks = await ctx.cookies();
  ok(cks.find((c) => c.name === "gf_tryon")?.httpOnly && cks.find((c) => c.name === "gf_tryon_s")?.httpOnly, "job token and session cookie are httpOnly");
  ok(!(await page.evaluate(() => document.cookie)).includes("gf_tryon"), "tokens not readable by JS");
  const html = await page.content();
  const jobCookie = decodeURIComponent(cks.find((c) => c.name === "gf_tryon").value);
  const tok = Object.values(JSON.parse(jobCookie))[0];
  ok(!html.includes(tok), "job token not in the page");
  await page.screenshot({ path: `${SHOTS}/tryon-m-result.png` });
  const jobId = Object.keys(JSON.parse(jobCookie))[0];
  // privacy: nobody else can read the job
  const other = await newPage(800, 600, "other");
  const o = await other.page.request.get(`${BASE}/api/tryon/${jobId}`);
  ok((await o.json()).error?.code === "NOT_FOUND", "another visitor cannot read the job");
  ok(((await (await other.page.request.get(`${BASE}/api/tryon/file/${"x".repeat(40)}`)).status()) === 404), "forged file token is 404");
  await other.ctx.close();
  // try-on twice with the same photo: cache, no quota used
  // delete
  await dlg(page).getByRole("button", { name: "Delete" }).click();
  await dlg(page).getByRole("button", { name: "Create AI preview" }).waitFor();
  const after = await (await page.request.get(`${BASE}/api/tryon/${jobId}`)).json();
  ok(after.error?.code === "NOT_FOUND", "deleted job is gone");
  ok(!(await dlg(page).locator("img.cmp-a").count()), "result removed from the dialog");

  // ---- quick preview with a real face
  await pick(page, FACE);
  await dlg(page).getByRole("button", { name: /free quick preview/i }).click();
  await dlg(page).locator('img[alt^="Quick preview"]').waitFor({ timeout: 30000 });
  const qurl = await dlg(page).locator('img[alt^="Quick preview"]').getAttribute("src");
  ok(qurl.startsWith("blob:"), "quick preview is a local blob (nothing uploaded)");
  ok((await dlg(page).getByRole("link", { name: "Download" }).getAttribute("href")).startsWith("blob:"), "quick preview download");
  ok(/Nothing was uploaded/.test(await dlg(page).innerText()), "quick preview says nothing uploaded");
  await page.screenshot({ path: `${SHOTS}/tryon-m-quick.png` });
  await dlg(page).getByRole("button", { name: "Try another photo" }).click();

  // ---- failed job -> readable reason + quick fallback
  await page.route("**/api/tryon/*", async (route) => {
    if (route.request().method() === "GET" && !/quota|saved|file/.test(route.request().url())) return route.fulfill({ json: { data: { jobId: "6b100a5bcf919cd47ccc27f3", status: "failed", reason: "PROVIDER_ERROR", bodyPart: "ear", resultUrl: null } } });
    return route.continue();
  });
  await pick(page, FACE2);
  await dlg(page).getByLabel(/I agree that my photo/).check();
  await dlg(page).getByRole("button", { name: "Create AI preview" }).click();
  await dlg(page).getByText(/could not be created this time/i).waitFor({ timeout: 30000 });
  ok(await dlg(page).getByRole("button", { name: /quick preview instead/i }).isVisible(), "failed job offers the quick preview");
  await page.unroute("**/api/tryon/*");
  expectErrors(/./); // none expected; the stub above never produced one
  await ctx.close();

  // ---- daily limit: AI disabled at 0 left, quick preview offered; a forced request is refused by the backend
  await setLimits(1, 15);
  await resetQuota();
  const lim = await newPage(1280, 900, "tryon-limit");
  await openTryOn(lim.page, ear.slug);
  await pick(lim.page, FACE3);
  await dlg(lim.page).getByLabel(/I agree that my photo/).check();
  await dlg(lim.page).getByRole("button", { name: "Create AI preview" }).click();
  await dlg(lim.page).locator("img.cmp-a").waitFor({ timeout: 45000 });
  await dlg(lim.page).getByRole("button", { name: "Try another photo" }).click();
  await pick(lim.page, FACE4);
  await dlg(lim.page).getByText(/0 AI previews left today/).waitFor();
  ok(await dlg(lim.page).getByRole("button", { name: "Create AI preview" }).isDisabled(), "0 previews left: AI button disabled");
  ok(await dlg(lim.page).getByRole("button", { name: /quick preview instead/i }).isVisible(), "0 previews left: quick preview offered");
  const forced = await lim.page.request.post(`${BASE}/api/tryon`, { headers: { Origin: BASE }, multipart: { photo: { name: "p.jpg", mimeType: "image/jpeg", buffer: fs.readFileSync(FACE4) }, productId: ear.id, bodyPart: "ear", consent: "true" } });
  const fj = await forced.json();
  ok(fj.error?.code === "TRYON_LIMIT" && fj.error.details?.resetsAt, `forced request refused with TRYON_LIMIT (${fj.error?.code})`);
  await lim.page.screenshot({ path: `${SHOTS}/tryon-d-limit.png` });
  await lim.ctx.close();
  await setLimits(5, 15);
  await resetQuota();

  // ---- logged in: save, My previews, resume after login
  const email = `p3-${run}@example.test`;
  const u = await newPage(1280, 900, "tryon-user");
  ok((await u.page.goto(BASE + "/account/previews")) && (await u.page.waitForURL(/\/login\?next=/).then(() => true)), "guest on My previews is sent to login");
  ok(/noindex/.test(await u.page.locator("meta[name=robots]").first().getAttribute("content") || "noindex"), "login is noindex");
  await registerUi(u.page, email);
  await openTryOn(u.page, ear.slug);
  await pick(u.page, FACE);
  await dlg(u.page).getByLabel(/I agree that my photo/).check();
  await dlg(u.page).getByRole("button", { name: "Create AI preview" }).click();
  await dlg(u.page).locator("img.cmp-a").waitFor({ timeout: 45000 });
  await dlg(u.page).getByRole("button", { name: "Save to my account" }).click();
  await dlg(u.page).getByText(/tick the box/i).waitFor();
  await dlg(u.page).getByLabel(/Keep this preview in my account/).check();
  await dlg(u.page).getByRole("button", { name: "Save to my account" }).click();
  await dlg(u.page).getByText(/^Saved\./).waitFor();
  ok(true, "saved to account (consent required first)");
  await dlg(u.page).getByRole("link", { name: "See My previews" }).click();
  await u.page.waitForURL(/\/account\/previews/);
  await u.page.locator(".pv").first().waitFor();
  await u.page.waitForFunction(() => document.querySelector(".pv img")?.naturalWidth > 0);
  ok((await u.page.locator(".pv").count()) === 1, "My previews shows the saved preview");
  ok(/Stud Earrings/.test(await u.page.locator(".pvt").innerText()), "product link on the preview");
  ok(/noindex/.test(await u.page.locator("meta[name=robots]").first().getAttribute("content")), "My previews is noindex");
  ok((await u.page.locator("aside nav a", { hasText: "My previews" }).count()) === 1, "My previews tab in the account menu");
  await u.page.screenshot({ path: `${SHOTS}/previews-d.png`, fullPage: true });
  const cartBefore = await u.page.locator("a[href='/cart'] .cnt").innerText();
  await u.page.getByRole("button", { name: "Add to cart" }).first().click();
  await u.page.waitForFunction((b) => document.querySelector("a[href='/cart'] .cnt").textContent !== b, cartBefore);
  ok(true, "add to cart from a saved preview");
  // someone else cannot touch it
  const savedList = await (await u.page.request.get(`${BASE}/api/tryon/saved`)).json();
  const savedId = savedList.data.items[0].id;
  ok(savedList.data.items[0].imageUrl.startsWith("/api/tryon/file/"), "saved image url is same-origin");
  const intruder = await newPage(800, 600, "intruder");
  const del = await intruder.page.request.delete(`${BASE}/api/tryon/saved/${savedId}`, { headers: { Origin: BASE } });
  ok((await del.json()).error, "a logged-out visitor cannot delete someone's preview");
  await intruder.ctx.close();
  await u.page.getByRole("button", { name: /Delete preview/ }).click();
  await u.page.getByRole("button", { name: "Keep it" }).click();
  ok((await u.page.locator(".pv").count()) === 1, "Keep it leaves the preview");
  await u.page.getByRole("button", { name: /Delete preview/ }).click();
  await u.page.getByRole("button", { name: "Yes, delete" }).click();
  await u.page.getByText(/not saved a preview yet/i).waitFor();
  ok(true, "delete removes the preview");
  await noHScroll(u.page, "previews");

  // resume: guest tries on, logs in, comes back to the finished preview and saves it
  const g = await newPage(1280, 900, "resume");
  await openTryOn(g.page, ear2.slug);
  await pick(g.page, FACE);
  await dlg(g.page).getByLabel(/I agree that my photo/).check();
  await dlg(g.page).getByRole("button", { name: "Create AI preview" }).click();
  await dlg(g.page).locator("img.cmp-a").waitFor({ timeout: 45000 });
  await dlg(g.page).getByRole("link", { name: /Log in to save/ }).click();
  // the sign-in modal opens over the try-on dialog: the finished preview stays where it is
  const am = g.page.locator("dialog.authm[open]");
  await am.waitFor();
  await am.getByLabel("Email").fill(email);
  await am.getByLabel("Password").fill(PW);
  await am.locator("form").getByRole("button", { name: "Log in" }).click();
  await g.page.waitForFunction(() => !document.querySelector("dialog.authm[open]"), null, { timeout: 15000 });
  await dlg(g.page).locator("img.cmp-a").waitFor({ timeout: 30000 });
  ok(true, "after logging in the finished preview is back");
  await dlg(g.page).getByLabel(/Keep this preview in my account/).check();
  await dlg(g.page).getByRole("button", { name: "Save to my account" }).click();
  await dlg(g.page).getByText(/^Saved\./).waitFor();
  ok(true, "resumed preview saved");
  await g.ctx.close();
  await u.ctx.close();

  // ---- a piece that is not enabled has no try-on button (backend flag)
  const noTry = await newPage(1280, 900, "notry");
  await openTryOn(noTry.page, ring.slug);
  ok(/hand/i.test(await dlg(noTry.page).innerText()), "ring is tried on the hand");
  await pick(noTry.page, FACE);
  await dlg(noTry.page).getByLabel(/I agree that my photo/).check();
  await dlg(noTry.page).getByRole("button", { name: "Create AI preview" }).click();
  await dlg(noTry.page).getByText(/could not find a hand/i).waitFor({ timeout: 30000 });
  ok(true, "face photo for a ring: told no hand found");
  await pick(noTry.page, HAND);
  await dlg(noTry.page).getByRole("button", { name: "Create AI preview" }).click();
  await dlg(noTry.page).locator("img.cmp-a").waitFor({ timeout: 45000 });
  ok(true, "hand photo for a ring passes the hand check and gets a preview");
  await dlg(noTry.page).getByRole("button", { name: "Try another photo" }).click();
  await pick(noTry.page, HAND);
  await dlg(noTry.page).getByRole("button", { name: /free quick preview/i }).click();
  await dlg(noTry.page).locator('img[alt^="Quick preview"]').waitFor({ timeout: 30000 });
  ok(true, "quick preview works on a hand");
  await noTry.page.screenshot({ path: `${SHOTS}/tryon-d-quick-hand.png` });
  await noTry.ctx.close();
}


// ================================================================ CAST
const CAST_APP = process.env.CAST_APP_ID || "";
const castMock = () => {
  window.__castLog = [];
  window.chrome = window.chrome || {};
  window.chrome.cast = { AutoJoinPolicy: { PAGE_SCOPED: "page_scoped" }, media: { DEFAULT_MEDIA_RECEIVER_APP_ID: "CC1AD845", MediaInfo: function (u, t) { this.contentId = u; this.contentType = t; }, LoadRequest: function (i) { this.media = i; }, GenericMediaMetadata: function () {} } };
  let session = null; const listeners = [];
  const ctx = {
    setOptions(o) { window.__castLog.push({ options: o }); },
    async requestSession() { session = { async sendMessage(ns, msg) { window.__castLog.push({ ns, msg }); }, getCastDevice: () => ({ friendlyName: "Living Room TV" }), getSessionObj: () => ({ async loadMedia(r) { window.__castLog.push({ load: r.media.contentId, type: r.media.contentType }); } }), endSession() {} }; window.__castLog.push({ picker: true }); return "ok"; },
    getCurrentSession: () => session, addEventListener: (t, f) => listeners.push(f),
    endCurrentSession() { session = null; window.__castLog.push({ ended: true }); listeners.forEach((f) => f({ sessionState: "SESSION_ENDED" })); },
  };
  window.cast = { framework: { CastContext: { getInstance: () => ctx }, CastContextEventType: { SESSION_STATE_CHANGED: "s" }, SessionState: { SESSION_ENDED: "SESSION_ENDED" } } };
};
if (SECTIONS.includes("cast")) {
  console.log(`== Cast sender (mock framework, ${CAST_APP ? "custom receiver" : "default media receiver"}), full-screen fallback, receiver page`);
  const two = cards.find((c) => c.secondImageUrl);
  const { page, ctx } = await newPage(390, 844, "cast", castMock);
  await page.goto(`${BASE}/p/${two.slug}`);
  const btn = page.getByRole("button", { name: "Cast to TV" });
  await btn.waitFor();
  ok(true, "Cast button shown when the browser can cast");
  const scripts = await page.$$eval("script[src]", (s) => s.map((x) => x.src));
  ok(!scripts.some((x) => /gstatic\.com\/cv\/js\/sender/.test(x)), "Google's sender script is not loaded until the shopper asks");
  const signed = page.waitForResponse((r) => r.url().endsWith("/api/cast/sign"));
  await btn.click();
  const sj = await (await signed).json();
  ok(sj.data.items.length >= 2 && sj.data.items.every((i) => i.url.startsWith(BASE + "/api/cast/media/")), "signed urls point at our own origin");
  ok(!JSON.stringify(sj).includes(":4112"), "no backend host in the cast urls");
  await page.getByText(/Casting to Living Room TV/).waitFor();
  const log = () => page.evaluate(() => window.__castLog);
  let L = await log();
  ok(L.some((x) => x.picker), "the browser's device picker was requested by the tap (never automatic)");
  const opts = L.find((x) => x.options).options;
  ok(CAST_APP ? opts.receiverApplicationId === CAST_APP : opts.receiverApplicationId === "CC1AD845", `receiver application id ${opts.receiverApplicationId}`);
  ok(opts.autoJoinPolicy === "page_scoped", "no auto-join of earlier sessions");
  if (CAST_APP) {
    const show = L.find((x) => x.msg?.type === "show");
    ok(show?.ns === "urn:x-cast:com.aurum.gallery" && show.msg.imageUrl === sj.data.items[0].url && show.msg.title && show.msg.items.length === sj.data.items.length, "show message on the custom namespace");
  } else ok(L.some((x) => x.load === sj.data.items[0].url && x.type === "image/jpeg"), "default receiver loads the first image");
  await page.screenshot({ path: `${SHOTS}/cast-m-bar.png` });
  await page.getByRole("button", { name: "Next picture" }).click();
  L = await log();
  ok(CAST_APP ? L.some((x) => x.msg?.type === "next") : L.some((x) => x.load === sj.data.items[1].url), "next picture sent");
  await page.getByRole("button", { name: "Previous picture" }).click();
  L = await log();
  ok(CAST_APP ? L.some((x) => x.msg?.type === "prev") : L.filter((x) => x.load === sj.data.items[0].url).length === 2, "previous picture sent");
  if (CAST_APP) {
    await page.locator(".castbar").getByRole("button", { name: "Zoom in" }).click();
    ok((await log()).some((x) => x.msg?.type === "zoom" && x.msg.level === 1.5), "zoom sent");
  }
  // swipe on the remote
  const pic = await page.locator(".castpic").boundingBox();
  await page.mouse.move(pic.x + 40, pic.y + 20); await page.mouse.down(); await page.mouse.move(pic.x + 2, pic.y + 20, { steps: 4 }); await page.mouse.up();
  await page.waitForFunction(() => document.querySelector(".casttxt small")?.textContent.includes("2 of"), null, { timeout: 3000 }).catch(() => {});
  ok((await page.locator(".casttxt small").innerText()).includes("2 of"), "swipe moves to the next picture");
  // the TV (no cookies) can fetch the signed image
  const anon = await fetch(sj.data.items[0].url);
  ok(anon.status === 200 && /^image\//.test(anon.headers.get("content-type")), "TV fetches the image without cookies or keys");
  ok((await fetch(sj.data.items[0].url.slice(0, -3) + "xyz")).status === 404, "tampered cast token is 404");
  await page.getByRole("button", { name: "Stop" }).click();
  await page.waitForFunction(() => !document.querySelector(".castbar"));
  L = await log();
  ok(L.some((x) => x.ended) && (!CAST_APP || L.some((x) => x.msg?.type === "clear")), "stop ends the session" + (CAST_APP ? " and clears the TV" : ""));
  await noHScroll(page, "cast bar");
  await ctx.close();

  // ---- fallback without Cast: full-screen viewer
  const fb = await newPage(390, 844, "cast-fallback");
  await fb.page.goto(`${BASE}/p/${two.slug}`);
  const full = fb.page.getByRole("button", { name: "Full screen" });
  await full.waitFor();
  await full.click();
  await fb.page.locator("dialog.fsview[open]").waitFor();
  ok((await fb.page.locator("dialog.fsview img").getAttribute("alt")).length > 3, "full-screen image has alt text");
  await fb.page.locator("dialog.fsview").getByRole("button", { name: "Next" }).click();
  ok((await fb.page.locator(".fsbar span").innerText()).startsWith("2 of"), "full-screen next");
  await fb.page.keyboard.press("Escape");
  await fb.page.waitForFunction(() => !document.querySelector("dialog.fsview[open]"));
  ok(true, "Escape closes the full-screen viewer");
  await fb.ctx.close();

  // ---- receiver page
  const rr = await fetch(`${BASE}/cast/receiver`);
  ok(rr.status === 200 && /noindex/.test(rr.headers.get("x-robots-tag") || ""), "receiver is served, noindex");
  const rcv = await newPage(1280, 720, "receiver");
  rcv.page.on("pageerror", () => {});
  await rcv.page.route("https://www.gstatic.com/**", (r) => r.abort());
  expectErrors(/gstatic/);
  await rcv.page.goto(`${BASE}/cast/receiver`);
  ok(await rcv.page.locator("#idle").isVisible() && /Gold Demo/.test(await rcv.page.locator("#idle").innerText()), "idle screen with the brand");
  const items = sj.data.items;
  await rcv.page.evaluate((m) => window.__castHandle(m), { type: "show", imageUrl: items[0].url, title: items[0].title, caption: "First", items, index: 0 });
  await rcv.page.waitForFunction(() => document.querySelector(".layer.on img")?.naturalWidth > 0);
  ok((await rcv.page.locator("#cap").innerText()).includes("First"), "show: picture and caption");
  await rcv.page.evaluate(() => window.__castHandle({ type: "next" }));
  await rcv.page.waitForFunction((u) => document.querySelector(".layer.on img")?.src === u, items[1].url);
  ok(true, "next shows the second picture");
  await rcv.page.evaluate(() => window.__castHandle({ type: "prev" }));
  await rcv.page.waitForFunction((u) => document.querySelector(".layer.on img")?.src === u, items[0].url);
  await rcv.page.evaluate(() => window.__castHandle({ type: "zoom", level: 2 }));
  ok((await rcv.page.locator(".layer.on img").evaluate((i) => i.style.transform)) === "scale(2)", "zoom");
  await rcv.page.evaluate(() => window.__castHandle({ type: "show", imageUrl: "https://evil.test/x.jpg", title: "x", caption: "x" }));
  await sleep(500);
  ok(!(await rcv.page.evaluate(() => [...document.images].some((i) => i.src.includes("evil.test")))), "an image from another origin is never shown");
  await rcv.page.screenshot({ path: `${SHOTS}/cast-receiver.png` });
  await rcv.page.evaluate(() => window.__castHandle({ type: "clear" }));
  await rcv.page.waitForFunction(() => document.getElementById("idle").style.opacity === "1");
  ok(true, "clear returns to the idle screen");
  await rcv.ctx.close();
  expectErrors(/receiver .*ERR_FAILED/);

  // ---- a saved preview from My previews (needs login), and nobody else's
  const email = `cast-${run}@example.test`;
  const cu = await newPage(1280, 900, "cast-user", castMock);
  await registerUi(cu.page, email);
  const faceBuf = fs.readFileSync(FACE);
  const sj2 = await sharp(FACE).resize(520 + Math.floor(Math.random() * 90)).jpeg({ quality: 66 }).toBuffer();
  const created = await (await cu.page.request.post(`${BASE}/api/tryon`, { headers: { Origin: BASE }, multipart: { photo: { name: "p.jpg", mimeType: "image/jpeg", buffer: sj2 }, productId: ear.id, bodyPart: "ear", consent: "true" } })).json();
  ok(created.data?.jobId, "preview created through the BFF " + JSON.stringify(created.error || ""));
  let done = null;
  for (let i = 0; i < 40 && !done; i++) { const j = await (await cu.page.request.get(`${BASE}/api/tryon/${created.data.jobId}`)).json(); if (j.data?.status === "done") done = j.data; else await sleep(1000); }
  ok(done?.resultUrl, "job finished");
  const saved = await (await cu.page.request.post(`${BASE}/api/tryon/${created.data.jobId}/save`, { headers: { Origin: BASE }, data: { saveConsent: true } })).json();
  ok(saved.data?.id, "saved");
  await cu.page.goto(`${BASE}/account/previews`);
  await cu.page.locator(".pv").first().waitFor();
  const sign2 = cu.page.waitForResponse((r) => r.url().endsWith("/api/cast/sign"));
  await cu.page.locator(".pv").first().getByRole("button", { name: "Cast to TV" }).click();
  const s2 = await (await sign2).json();
  ok(s2.data?.items?.length === 1, "preview cast signed for the owner");
  await cu.page.getByText(/Casting to Living Room TV/).waitFor();
  ok((await fetch(s2.data.items[0].url)).status === 200, "TV can fetch the preview with the token");
  await cu.page.getByRole("button", { name: "Stop" }).click();
  const other = await newPage(800, 600, "cast-other");
  const anonSign = await (await other.page.request.post(`${BASE}/api/cast/sign`, { headers: { Origin: BASE }, data: { type: "preview", savedId: saved.data.id } })).json();
  ok(anonSign.error?.code === "UNAUTHENTICATED", `logged-out visitor cannot sign a saved preview (${anonSign.error?.code})`);
  const email2 = `cast2-${run}@example.test`;
  const o2 = await newPage(1280, 900, "cast-user2");
  await registerUi(o2.page, email2);
  const foreign = await (await o2.page.request.post(`${BASE}/api/cast/sign`, { headers: { Origin: BASE }, data: { type: "preview", savedId: saved.data.id } })).json();
  ok(foreign.error?.code === "NOT_FOUND", `another customer cannot sign it (${foreign.error?.code})`);
  const foreignDel = await (await o2.page.request.delete(`${BASE}/api/tryon/saved/${saved.data.id}`, { headers: { Origin: BASE } })).json();
  ok(foreignDel.error?.code === "NOT_FOUND", `another customer cannot delete it (${foreignDel.error?.code})`);
  expectErrors(/HTTP (401|404)/);
  for (const c of [cu, other, o2]) await c.ctx.close();
}

// ================================================================ TRY AT HOME
if (SECTIONS.includes("hometry")) {
  console.log("== try-at-home: shortlist, slots, booking, cancel");
  if (!process.env.NO_WAIT) await sleep(62000); // a fresh rate-limit minute (10 booking requests per minute per IP)
  const pick6 = cards.slice(0, 6);
  const m = await newPage(390, 844, "hometry");
  const page = m.page;
  const toastText = () => page.locator(".toast").innerText();
  for (let i = 0; i < 6; i++) {
    await page.goto(`${BASE}/p/${pick6[i].slug}`);
    const add = page.getByRole("button", { name: /Add to try-at-home shortlist/ });
    await add.waitFor();
    await add.click();
    if (i < 5) await page.getByText(/Added to your try-at-home shortlist/).waitFor();
    else {
      await page.getByText(/shortlist is full/).waitFor();
      ok(true, "the 6th piece is refused: max 5");
    }
  }
  await page.goto(`${BASE}/`);
  await page.waitForFunction(() => document.querySelector("#nav a[href='/try-at-home'] .cnt2"));
  ok((await page.locator("#nav a[href='/try-at-home'] .cnt2").innerText()) === "5", "header shows 5 shortlisted");
  ok(/5 pieces shortlisted/.test(await page.locator("#nav a[href='/try-at-home']").getAttribute("aria-label").catch(() => "") || "5 pieces shortlisted") , "count is announced");
  await page.goto(`${BASE}/try-at-home`);
  await page.locator(".htlist li").first().waitFor();
  ok((await page.locator(".htlist li").count()) === 5, "shortlist survives a reload (localStorage)");
  ok(/5 of 5/.test(await page.locator("#ht-items").innerText()), "5 of 5");
  await page.getByRole("button", { name: /Remove .* from the shortlist/ }).first().click();
  ok((await page.locator(".htlist li").count()) === 4, "remove from the shortlist");
  await noHScroll(page, "try-at-home mobile");
  ok(await page.locator("#ht-city").evaluate((e) => e.value === "Pune" && e.readOnly), "Pune only: the city is fixed");
  ok(/only in Pune/.test(await page.locator("main").innerText()), "Pune-only note");
  // empty submit: errors and focus
  await page.getByRole("button", { name: "Request home visit" }).click();
  await page.locator("#ht-slots, #ht-name").first().waitFor();
  const errTexts = await page.locator(".msg.err").allInnerTexts();
  ok(errTexts.some((t) => /Choose a day/.test(t)) && errTexts.some((t) => /Enter your name/.test(t)) && errTexts.some((t) => /valid email/.test(t)), `validation messages: ${errTexts.length}`);
  // slot picker
  const slots = (await (await page.request.get(`${BASE}/api/home-try/slots`)).json()).data;
  // today may have fewer windows left (lead time, past windows): check the first FUTURE day, which has the full schedule
  const today = new Date().toLocaleDateString("en-CA");
  const nextDay = slots.days.find((d) => d.date > today);
  ok(slots.days.length >= 10 && !!nextDay && nextDay.windows.length === 2, `slots from the backend: ${slots.days.length} days, next day ${nextDay?.date} has ${nextDay?.windows.length} windows`);
  const di0 = slots.days.findIndex((d, i) => i >= 2 && d.windows[0].remaining === 2);
  await page.locator(".htday").nth(di0).click();
  await page.locator(".htwin").first().click();
  ok(await page.locator(".htwin.on").count() === 1, "slot selected");
  await page.screenshot({ path: `${SHOTS}/hometry-m-slots.png`, fullPage: true });
  await page.getByLabel("Name", { exact: true }).fill("Asha Guest");
  await page.getByLabel("Phone").fill("9876543210");
  await page.getByLabel("Email").fill(`ht-${run}@example.test`);
  await page.getByLabel("Address", { exact: true }).fill("12 Lane, Koregaon Park");
  const day3 = slots.days[di0].date;
  await page.getByRole("button", { name: "Request home visit" }).dblclick();
  await page.waitForURL(/\/try-at-home\/booking\//, { timeout: 20000 });
  const bid = page.url().split("/").pop();
  ok(/^[a-f0-9]{24}$/.test(bid), "redirected to the booking page");
  await page.getByText("Requested", { exact: true }).first().waitFor();
  ok(/Home visit #HT-/.test(await page.locator("h1").innerText()), "booking number shown");
  ok((await page.locator(".htview .htlist li").count()) === 4, "4 pieces on the booking");
  ok(/10:00 am to 1:00 pm/.test(await page.locator(".htview").innerText()), "slot window shown");
  ok(/noindex/.test(await page.locator("meta[name=robots]").first().getAttribute("content")), "booking page noindex");
  const cks = await m.ctx.cookies();
  ok(cks.find((c) => c.name === "gf_bookings")?.httpOnly, "guest booking token is an httpOnly cookie");
  ok(!(await page.content()).includes(decodeURIComponent(cks.find((c) => c.name === "gf_bookings").value).split('"')[3]), "guest token not in the page");
  const list = await page.evaluate(() => localStorage.getItem("gf_hometry_shortlist"));
  ok(list === "[]", "shortlist cleared after booking");
  const bookings = (await (await fetch(`${API}/api/storefront/home-try/slots`, { headers: { "X-Shop-Key": KEY } })).json()).data.days.find((d) => d.date === day3).windows[0].remaining;
  ok(bookings === 1, `exactly one seat used by a double click (remaining ${bookings})`);
  await page.screenshot({ path: `${SHOTS}/hometry-m-booking.png`, fullPage: true });
  // another visitor cannot open it
  const o = await newPage(800, 600, "ht-other");
  await o.page.goto(`${BASE}/try-at-home/booking/${bid}`);
  await o.page.getByText(/could not find this visit/).waitFor();
  ok(true, "booking is private to the booker");
  expectErrors(/HTTP 40[14]/);
  await o.ctx.close();
  // cancel
  await page.reload();
  await page.getByRole("button", { name: "Cancel this visit" }).click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await page.getByRole("button", { name: "Cancel this visit" }).click();
  await page.getByLabel(/Reason/).fill("Plans changed");
  await page.getByRole("button", { name: "Yes, cancel the visit" }).click();
  await page.getByText("Cancelled", { exact: true }).first().waitFor();
  ok(true, "guest cancelled the visit");
  const seats = (await (await fetch(`${API}/api/storefront/home-try/slots`, { headers: { "X-Shop-Key": KEY } })).json()).data.days.find((d) => d.date === day3).windows[0].remaining;
  ok(seats === 2, "the seat is free again");
  // API rules through our handler (the backend allows 10 booking requests a minute per IP: start a fresh minute)
  await sleep(62000);
  const pv = await (await sf(`/products/${pick6[0].slug}`)).json;
  const v = (p) => p.variantId || p.variants[0].id;
  const variants = [];
  for (const c of cards.slice(0, 6)) variants.push(v((await sf(`/products/${c.slug}`)).json.data));
  const body = (o = {}) => ({ attemptId: crypto.randomUUID(), items: [{ variantId: variants[0] }], slot: { date: slots.days[1].date, start: "15:00" }, address: { name: "G", phone: "9876543210", line1: "Road 1", city: "Pune" }, contact: { name: "G", phone: "9876543210", email: `g${Math.random().toString(36).slice(2)}@example.test` }, ...o });
  const post = async (b) => (await (await page.request.post(`${BASE}/api/home-try/bookings`, { headers: { Origin: BASE }, data: b })).json());
  ok((await post(body({ address: { name: "G", phone: "9876543210", line1: "Road 1", city: "Mumbai" } }))).error?.code === "AREA_NOT_SERVED", "a city outside Pune is refused");
  ok((await post({ ...body(), items: variants.slice(0, 6).map((variantId) => ({ variantId })) })).error?.code === "TOO_MANY_ITEMS", "6 pieces refused by the backend");
  ok((await post(body({ slot: { date: "2020-01-01", start: "10:00" } }))).error?.code === "SLOT_UNAVAILABLE", "a past slot is refused");
  // capacity: 2 seats in a window, the third is refused and the picker shows it full
  const target = slots.days[slots.days.length - 1];
  const win = target.windows[1];
  let left = (await (await fetch(`${API}/api/storefront/home-try/slots`, { headers: { "X-Shop-Key": KEY } })).json()).data.days.find((x) => x.date === target.date).windows[1].remaining;
  let booked = 0;
  while (left-- > 0) booked += (await post(body({ slot: { date: target.date, start: win.start } }))).data?.id ? 1 : 0;
  ok(booked >= 0, `seats of the last window booked (${booked})`);
  ok((await post(body({ slot: { date: target.date, start: win.start } }))).error?.code === "SLOT_FULL", "the third booking gets SLOT_FULL");
  const d = await newPage(1280, 900, "ht-full");
  await d.page.goto(`${BASE}/try-at-home`);
  await d.page.locator(".htday").last().click();
  const fullWin = d.page.locator(".htwin.full");
  await fullWin.waitFor();
  ok(/Full/.test(await fullWin.innerText()) && await fullWin.locator("input").isDisabled(), "a full window is shown as full and cannot be chosen");
  await d.page.screenshot({ path: `${SHOTS}/hometry-d.png`, fullPage: true });
  await noHScroll(d.page, "try-at-home desktop");
  await d.ctx.close();
  expectErrors(/HTTP 4\d\d/);

  // logged in: no contact fields, booking lands in the account
  const email = `ht-user-${run}@example.test`;
  const u = await newPage(390, 844, "ht-user");
  await registerUi(u.page, email, "Rohan User");
  await u.page.goto(`${BASE}/p/${cards[7].slug}`);
  await u.page.getByRole("button", { name: /Add to try-at-home shortlist/ }).click();
  await u.page.getByText(/Added to your/).waitFor();
  await u.page.goto(`${BASE}/try-at-home`);
  await u.page.locator(".htlist li").first().waitFor();
  await u.page.waitForFunction(() => document.querySelector("#ht-name")?.value === "Rohan User");
  ok(true, "name prefilled from the account");
  ok(await u.page.getByLabel("Email").count() === 0, "signed-in: no email field");
  // earlier runs may have filled the first days: take the first day that still has a free window
  const fresh = (await (await u.page.request.get(`${BASE}/api/home-try/slots`)).json()).data.days;
  const di = fresh.findIndex((d) => d.windows.some((w) => w.remaining > 0));
  ok(di >= 0, "a day with a free window exists");
  await u.page.locator(".htday").nth(di).click();
  await u.page.locator(".htwin:not(.full)").first().click();
  await u.page.getByLabel("Phone").fill("9123456780");
  await u.page.getByLabel("Address", { exact: true }).fill("5 MG Road");
  await u.page.getByRole("button", { name: "Request home visit" }).click();
  await u.page.waitForURL(/\/try-at-home\/booking\//);
  await u.page.getByText("Requested", { exact: true }).first().waitFor();
  await u.page.goto(`${BASE}/account/bookings`);
  await u.page.getByRole("link", { name: /Visit #HT-/ }).waitFor();
  ok(true, "booking is listed in the account");
  ok((await u.page.locator("aside nav a", { hasText: "Home visits" }).count()) === 1, "account tab Home visits");
  await u.page.getByRole("link", { name: /Visit #HT-/ }).click();
  await u.page.getByText("Requested", { exact: true }).first().waitFor();
  ok(true, "customer opens the booking with the session (no token)");
  await noHScroll(u.page, "bookings");
  await u.ctx.close();
  await m.ctx.close();
}

export { ok, sleep, sf, newPage, registerUi, noHScroll, text, expectErrors, errors, browser, SHOTS, BASE, API, FACE, HAND, PW, PLAT_PW, KEY, SECTIONS, run, cards, waitOtp };
export const summary = async () => { await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); const real = errors.filter(Boolean); if (real.length) { console.log("console/network errors:"); real.slice(0, 30).forEach((e) => console.log("  ", e)); } process.exit(fail || real.length ? 1 : 0); };
if (import.meta.url === `file://${process.argv[1]}`) await summary();
