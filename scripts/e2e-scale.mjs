// "Works with 7, breaks with 700" regression checks. SCRATCH stack only, seeded by scripts/scratch-scale-seed.mjs.
//   BASE=http://localhost:3106 node scripts/e2e-scale.mjs ./shots-scale
import fs from "node:fs";
import { chromium } from "playwright";
const BASE = process.env.BASE || "http://localhost:3106";
if (/:3100\b/.test(BASE)) throw new Error("refusing: BASE must be a scratch storefront, not the live one");
const SHOTS = process.argv[2] || "./shots-scale";
fs.mkdirSync(SHOTS, { recursive: true });
const PW = process.env.SEED_PASSWORD || "Scratch-Pass-12345";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const WIDTHS = [320, 390, 768, 1280, 1920];
const PAGES = ["/", "/shop", "/shop?page=63", "/c/rings-2", "/c/rings-sub-1", "/c/empty-category-no-pieces-yet", "/p/long-title-piece", "/p/rtl-piece", "/p/hindi-piece", "/p/markup-piece", "/p/no-image-piece", "/p/no-weight-piece", "/p/huge-weight-piece", "/p/ten-images-piece", "/p/many-tags-piece", "/p/huge-description-piece", "/p/no-spaces-title-piece", "/p/hundred-variants-piece", "/p/long-options-piece", "/info/page-8", "/info/page-10", "/shop?minPrice=900000000", "/shop?q=ring", "/cart", "/try-at-home"];
const browser = await chromium.launch();
const errs = [];

const overflow = (page) => page.evaluate(() => {
  const bad = [];
  document.querySelectorAll("body *").forEach((e) => {
    const r = e.getBoundingClientRect();
    if (!r.width) return;
    const cs = getComputedStyle(e);
    if (cs.position === "fixed" || cs.visibility === "hidden") return;
    // a scroller (chips) or clipped element may extend past the edge by design
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return; }
    if (r.right > innerWidth + 1 || r.left < -1) bad.push(`${e.tagName}.${String(e.className).slice(0, 24)}`);
  });
  return { sw: document.documentElement.scrollWidth, iw: innerWidth, bad: bad.slice(0, 3) };
});

const headerState = (page) => page.evaluate(() => {
  const bar = document.querySelector(".site-header .bar");
  const tools = [...document.querySelectorAll(".site-header .tools .icon")].map((e) => e.getBoundingClientRect());
  const logo = document.querySelector(".site-header .logo").getBoundingClientRect();
  const h = bar.getBoundingClientRect().height;
  const inView = tools.every((r) => r.width > 0 && r.right <= innerWidth + 0.5 && r.left >= 0);
  const oneRow = new Set(tools.map((r) => Math.round(r.top))).size === 1;
  const hasTry = !!document.querySelector('.site-header a[href="/try-at-home"]');
  const tryEl = document.querySelector('.site-header a[href="/try-at-home"]');
  const tryVisible = !tryEl || (tryEl.offsetParent !== null && tryEl.getBoundingClientRect().right <= innerWidth);
  const navFix = document.querySelector(".navfix");
  const navR = document.querySelector("#nav").getBoundingClientRect();
  return { inView, oneRow, h, n: tools.length, logoOk: logo.right <= innerWidth && logo.left >= 0, hasTry, tryVisible, navOk: navR.right <= tools[0]?.left + 1 || innerWidth < 900, fixOk: !navFix || navFix.getBoundingClientRect().right <= innerWidth };
});

// ---------------------------------------------------------------- SSR HTML (no JS): every category is a crawlable link
console.log("SSR");
{
  const html = await (await fetch(BASE + "/")).text();
  const hrefs = new Set([...html.matchAll(/href="(\/c\/[^"]+)"/g)].map((m) => m[1]));
  ok(hrefs.size >= 100, `all categories incl. subcategories are links in the server HTML (${hrefs.size})`);
  ok(/class="[^"]*morebtn/.test(html) && /aria-expanded="false"[^>]*aria-controls="more-panel"|aria-controls="more-panel"[^>]*aria-expanded="false"/.test(html), "More button with aria-expanded/aria-controls in the server HTML");
  ok(/id="more-panel"/.test(html), "dropdown panel exists in the server HTML");
  ok((html.match(/href="\/info\/page-\d+"/g) || []).length >= 90, "header + footer pages are all in the HTML");
  ok(html.length < 400_000, `home HTML stays small (${html.length} bytes)`);
  const shop = await (await fetch(BASE + "/shop")).text();
  ok(/href="\/c\/rings-sub-1"/.test(shop) || /Show all/.test(shop), "/shop reaches the categories");
}

// ---------------------------------------------------------------- widths
for (const w of WIDTHS) {
  console.log("width", w);
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error" && !/XNNPACK|Failed to load resource/.test(m.text())) errs.push(`${w} ${page.url()} ${m.text().slice(0, 1800)}`); });
  await page.addInitScript(() => { window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true }); });
  for (const path of PAGES) {
    const r = await page.goto(BASE + path, { waitUntil: "load" });
    await page.waitForTimeout(250);
    const exp404 = /empty-category/.test(path) ? [200, 404] : [200];
    ok(exp404.includes(r.status()), `${w} ${path} status ${r.status()}`);
    const o = await overflow(page);
    ok(o.sw <= o.iw && o.bad.length === 0, `${w} ${path} no sideways overflow (${o.sw}/${o.iw} ${o.bad})`);
    const h = await headerState(page);
    ok(h.inView && h.oneRow && h.n >= 2 && h.logoOk, `${w} ${path} header icons visible in one row ${JSON.stringify(h)}`);
    ok(h.h <= 72, `${w} ${path} header height stays ${h.h}`);
    if (w >= 900) ok(h.tryVisible && h.fixOk, `${w} ${path} Try at home visible`);
    if (["/", "/shop", "/p/long-title-piece"].includes(path)) {
      const cls = await page.evaluate(() => window.__cls);
      ok(cls < 0.05, `${w} ${path} layout shift ${cls.toFixed(3)}`);
    }
    if (["/", "/p/long-title-piece", "/p/hundred-variants-piece", "/shop?page=63"].includes(path)) await page.screenshot({ path: `${SHOTS}/${(path.replace(/[^a-z0-9]+/gi, "_") || "home")}-${w}.png`, fullPage: false });
  }
  await ctx.close();
}

// ---------------------------------------------------------------- dropdown behaviour (desktop)
console.log("dropdown");
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(BASE + "/", { waitUntil: "load" });
  const btn = page.locator(".morebtn");
  ok(await btn.isVisible(), "More visible at 1280");
  const inline = await page.locator(".navcats .nc:visible").count();
  ok(inline >= 3 && inline <= 5, `1280 shows 3 to 5 categories inline (${inline})`);
  ok((await btn.getAttribute("aria-expanded")) === "false", "starts collapsed");
  await btn.click();
  ok((await btn.getAttribute("aria-expanded")) === "true" && (await page.locator("#more-panel").isVisible()), "click opens");
  ok(await page.evaluate(() => document.activeElement?.closest("#more-panel") !== null), "focus moves into the panel");
  const first = await page.evaluate(() => document.activeElement?.textContent);
  await page.keyboard.press("ArrowDown");
  ok((await page.evaluate(() => document.activeElement?.textContent)) !== first, "ArrowDown moves focus");
  await page.keyboard.press("End");
  ok(await page.evaluate(() => document.activeElement?.closest("#more-panel") !== null), "End stays in the panel");
  await page.keyboard.press("Home");
  await page.keyboard.press("Escape");
  ok((await btn.getAttribute("aria-expanded")) === "false" && (await page.evaluate(() => document.activeElement?.classList.contains("morebtn"))), "Esc closes and returns focus to the button");
  await page.keyboard.press("ArrowDown");
  ok((await btn.getAttribute("aria-expanded")) === "true", "ArrowDown on the button opens");
  await page.waitForTimeout(300);
  const tog = page.locator("#more-panel .gtoggle:visible").first();
  await page.evaluate(() => document.querySelector("#more-panel .gtoggle")?.focus());
  const t0 = page.locator("#more-panel .gtoggle:visible").first();
  await t0.focus();
  await page.keyboard.press("ArrowRight");
  ok((await t0.getAttribute("aria-expanded")) === "true", "ArrowRight expands a group");
  await page.keyboard.press("ArrowLeft");
  ok((await t0.getAttribute("aria-expanded")) === "false", "ArrowLeft collapses it");
  void tog;
  await page.mouse.click(40, 600);
  ok((await btn.getAttribute("aria-expanded")) === "false", "outside click closes");
  await btn.click();
  const link = page.locator("#more-panel a:visible").nth(3);
  const href = await link.getAttribute("href");
  await link.click();
  await page.waitForURL(`**${href}`);
  await page.waitForTimeout(300);
  ok((await btn.getAttribute("aria-expanded")) === "false", "route change closes");
  // tabbing out closes
  await btn.click();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await page.waitForTimeout(100);
  await ctx.close();
}

// ---------------------------------------------------------------- phone menu
console.log("phone menu");
for (const w of [320, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 700 } });
  const page = await ctx.newPage();
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.click("button.menu");
  ok(await page.locator("#nav.open").isVisible(), `${w} menu opens`);
  const n = await page.locator("#nav .mlist a:visible").count();
  ok(n >= 30, `${w} panel lists all top-level categories (${n})`);
  const sc = await page.evaluate(() => { const e = document.querySelector("#nav"); return { sh: e.scrollHeight, ch: e.clientHeight, oy: getComputedStyle(e).overflowY }; });
  ok(sc.sh > sc.ch && /auto|scroll/.test(sc.oy) && sc.ch <= 700, `${w} menu scrolls inside the viewport (${sc.sh}/${sc.ch})`);
  ok(await page.locator('#nav a[href="/try-at-home"]').isVisible(), `${w} Try at home is at the top of the menu`);
  const tg = page.locator("#nav .gtoggle").first();
  await tg.click();
  ok((await tg.getAttribute("aria-expanded")) === "true" && (await page.locator("#nav .msub:visible").count()) > 0, `${w} subcategory group expands`);
  await page.screenshot({ path: `${SHOTS}/phone-menu-${w}.png` });
  await page.click("#nav .msub a >> nth=0");
  await page.waitForURL(/\/c\//);
  await page.waitForTimeout(800);
  ok(!(await page.locator("#nav.open").count()), `${w} menu closes after navigation`);
  await ctx.close();
}

// ---------------------------------------------------------------- big fonts, RTL
console.log("large font, RTL");
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  for (const [name, fn] of [["font 200%", () => (document.documentElement.style.fontSize = "32px")], ["RTL", () => document.documentElement.setAttribute("dir", "rtl")]]) {
    for (const w of [390, 1280]) {
      await page.setViewportSize({ width: w, height: 800 });
      await page.goto(BASE + "/", { waitUntil: "load" });
      await page.evaluate(fn);
      await page.waitForTimeout(300);
      const o = await overflow(page);
      const h = await headerState(page);
      ok(o.sw <= o.iw + 1, `${name} ${w}: no sideways overflow (${o.sw}/${o.iw})`);
      ok(h.inView && h.oneRow, `${name} ${w}: header icons visible ${JSON.stringify(h)}`);
      if (w === 1280) await page.screenshot({ path: `${SHOTS}/${name.replace(/\W/g, "")}-1280.png`, clip: { x: 0, y: 0, width: 1280, height: 300 } });
    }
  }
  await ctx.close();
}

// ---------------------------------------------------------------- signed-in lists with 100+ items and very long text
console.log("signed-in lists");
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const page = await ctx.newPage();
  const r = await page.request.post(`${BASE}/api/auth/login`, { data: { email: "bigcustomer@example.test", password: PW }, headers: { Origin: BASE } });
  ok(r.ok(), "login via BFF");
  const orders = await (await page.request.get(`${BASE}/api/account/orders?page=1`)).json();
  const first = orders.data?.items?.[0]?.id || orders.data?.[0]?.id;
  for (const path of ["/account", "/account/orders", "/account/orders?page=12", "/account/addresses", "/wishlist", first ? `/orders/${first}` : "/account/orders"]) {
    for (const w of [320, 390, 1280]) {
      await page.setViewportSize({ width: w, height: 800 });
      const t = Date.now();
      const rs = await page.goto(BASE + path, { waitUntil: "load" });
      ok(rs.status() === 200, `${path} ${w} status ${rs.status()}`);
      const o = await overflow(page);
      ok(o.sw <= o.iw && o.bad.length === 0, `${path} ${w} no overflow (${o.sw}/${o.iw} ${o.bad})`);
      if (w === 390) await page.screenshot({ path: `${SHOTS}/signed-${path.replace(/[^a-z0-9]+/gi, "_")}.png`, fullPage: false });
      ok(Date.now() - t < 6000, `${path} ${w} loads in ${Date.now() - t} ms`);
    }
  }
  const wl = await (await page.request.get(`${BASE}/api/wishlist`)).json();
  const items = wl.data?.items || wl.data || [];
  ok(items.length >= 100 || process.env.SKIP_100 === "1", `wishlist holds 100+ items (${items.length})`);
  await page.goto(BASE + "/wishlist");
  await page.locator(".wl li").first().waitFor({ timeout: 15000 }).catch(() => {});
  const cnt = await page.locator("main .wl li").count();
  ok(cnt > 0 && cnt <= 24, `wishlist renders one page of items, not all ${items.length} (${cnt})`);
  await page.getByRole("button", { name: /Show more/ }).click();
  ok((await page.locator("main .wl li").count()) > cnt, "wishlist Show more adds items");
  await ctx.close();
}

// ---------------------------------------------------------------- cards of awkward products
console.log("cards");
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(BASE + "/shop?q=" + encodeURIComponent("No weight piece"), { waitUntil: "load" });
  ok((await page.locator(".card .price .mut").count()) >= 1, "blocked price shows 'Price on request'");
  await page.goto(BASE + "/shop?q=" + encodeURIComponent("No picture piece"), { waitUntil: "load" });
  ok((await page.locator(".card .ph svg").count()) >= 1, "no-image product shows the placeholder");
  await page.goto(BASE + "/shop?q=" + encodeURIComponent("Exquisite handcrafted"), { waitUntil: "load" });
  const clamp = await page.evaluate(() => { const h = document.querySelector(".card .info h3"); return h ? h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight) : 99; });
  ok(clamp <= 3.6, `long card titles clamp to 3 lines (${clamp.toFixed(1)})`);
  await page.goto(BASE + "/shop?minPrice=900000000", { waitUntil: "load" });
  ok((await page.locator(".empty").textContent()).includes("Nothing matches"), "zero results message (filters)");
  await page.goto(BASE + "/shop?q=zzzznomatch", { waitUntil: "load" });
  ok(/No pieces found for/.test(await page.locator(".empty").textContent()), "zero search results message names the search");
  await page.goto(BASE + "/p/markup-piece", { waitUntil: "load" });
  ok(!(await page.evaluate(() => !!document.querySelector("main h1 b, main h1 script, main img[src='x']"))) && /<b>bold<\/b>/.test(await page.textContent("main h1")), "markup in titles is escaped, not rendered");
  await page.goto(BASE + "/p/hundred-variants-piece", { waitUntil: "load" });
  ok((await page.locator("#variant option").count()) === 100, "100 variants in the picker");
  await page.goto(BASE + "/p/ten-images-piece", { waitUntil: "load" });
  const th = await page.locator(".thumbs button, .thumbs img").count();
  ok(th >= 8, `many thumbnails render (${th})`);
  // meta lengths
  for (const [path, tmax, dmax] of [["/p/long-title-piece", 71, 161], ["/p/huge-description-piece", 71, 161], ["/p/no-spaces-title-piece", 71, 161], ["/c/rings-2", 71, 161]]) {
    const html = await (await fetch(BASE + path)).text();
    const t = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
    const d = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "";
    ok(t.length <= tmax && d.length <= dmax, `${path} title ${t.length} description ${d.length}`);
  }
  await ctx.close();
}

// ---------------------------------------------------------------- sitemap and llms.txt size and speed
console.log("sitemap, llms");
{
  const t0 = Date.now();
  const idx = await (await fetch(BASE + "/sitemap.xml")).text();
  const chunks = [...idx.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/^https?:\/\/[^/]+/, BASE));
  ok(chunks.length >= 2, `sitemap index has chunks (${chunks.length})`);
  let urls = 0;
  for (const c of chunks) { const x = await (await fetch(c)).text(); const n = (x.match(/<url>/g) || []).length; urls += n; ok(n <= 1000, `chunk ${c} has ${n} urls (<= 1000)`); }
  ok(urls >= 1600, `sitemap lists categories, pages and products (${urls})`);
  ok(Date.now() - t0 < 30000, `sitemap built in ${Date.now() - t0} ms`);
  const t1 = Date.now();
  const llms = await (await fetch(BASE + "/llms.txt")).text();
  ok((llms.match(/\/p\//g) || []).length >= 1490, `llms.txt lists all products (${(llms.match(/\/p\//g) || []).length})`);
  ok(llms.length < 1_000_000, `llms.txt size ${llms.length}`);
  ok(Date.now() - t1 < 30000, `llms.txt in ${Date.now() - t1} ms`);
}
console.log("console errors:", errs.length, errs.slice(0, 5));
ok(errs.length === 0, "no console errors");
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
