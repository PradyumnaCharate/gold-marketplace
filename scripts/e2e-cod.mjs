// Cash on delivery journey (SCRATCH stack only): no limit -> works; Super Admin sets a limit in the platform UI -> a big cart shows the message
// and the server refuses (COD_LIMIT); a small cart still works; with an online gateway the message points to it; the shop admin never sees the limit.
//   BASE=http://localhost:3104 API=http://localhost:4124 PLATFORM_UI=http://localhost:5224 SHOP_UI=http://localhost:5225 SHOP_KEY=... PW=... node scripts/e2e-cod.mjs shots
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE || "http://localhost:3104";
const API = process.env.API || "http://localhost:4124";
const PUI = process.env.PLATFORM_UI || "http://localhost:5224";
const SUI = process.env.SHOP_UI || "http://localhost:5225";
const KEY = process.env.SHOP_KEY;
const PW = process.env.PW || "Scratch-Pass-12345";
const SLUG = "gold-demo";
const SHOTS = process.argv[2] || "./shots";
if (!KEY) throw new Error("SHOP_KEY required");
if (!/localhost|127\.0\.0\.1/.test(API) || /:4000\b/.test(API) || /:4120\b/.test(API)) throw new Error("refusing: API must be the scratch backend");
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const errors = [];
const j = async (path, init = {}, token) => {
  const r = await fetch(API + path, { ...init, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers || {}) } });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const plat = (await j("/api/platform/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@platform.local", password: PW }) })).json.data.accessToken;
const shopId = ((await j(`/api/platform/shops?q=${SLUG}`, {}, plat)).json.data.find((s) => s.slug === SLUG))._id;
const owner = (await j("/api/admin/auth/login", { method: "POST", body: JSON.stringify({ shopSlug: SLUG, email: "owner@gold-demo.local", password: PW }) })).json.data.accessToken;
const setLimit = (v) => j(`/api/platform/shops/${shopId}`, { method: "PATCH", body: JSON.stringify({ codMaxOrderMinor: v }) }, plat);
const orders = async () => (await j("/api/admin/orders?pageSize=100", {}, owner)).json.data;
const methods = async () => (await (await fetch(`${API}/api/storefront/payment-methods`, { headers: { "X-Shop-Key": KEY } })).json()).data;
const fmt = (m) => "₹" + (m % 100 === 0 ? (m / 100).toLocaleString("en-IN") : (m / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 }));

const browser = await chromium.launch();
async function newPage(label, w = 1280, h = 900) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error" && !/422/.test(m.text())) errors.push(`${label} ${page.url()} ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`${label} ${page.url()} ${e.message}`));
  return { ctx, page };
}
const variantOf = async (slug) => { const p = (await (await fetch(`${API}/api/storefront/products/${slug}`, { headers: { "X-Shop-Key": KEY } })).json()).data; return p.variantId || p.variants[0].id || p.variants[0].variantId; };
async function fill(page, shop = true) {
  await page.fill("#co-email", `cod-${Date.now().toString(36)}@example.test`);
  await page.fill("#co-name", "Asha Kulkarni"); await page.fill("#co-phone", "9876543210");
  await page.fill("#co-line1", "12 MG Road"); await page.fill("#co-postalCode", "411001");
  await page.fill("#co-city", "Pune"); await page.locator("#co-city").blur();
  await page.waitForFunction(() => document.querySelector("#co-city-status")?.textContent?.includes("We deliver to Pune"), null, { timeout: 10000 });
  await page.waitForSelector("input[name=shippingMethod]");
}
async function cartWith(page, slug, qty = 1) {
  const r = await page.request.post(`${BASE}/api/cart/items`, { data: { variantId: await variantOf(slug), quantity: qty }, headers: { Origin: BASE } });
  const jj = await r.json(); if (jj.error) throw new Error("add: " + JSON.stringify(jj.error));
}
const cartTotal = async (page) => (await (await page.request.get(`${BASE}/api/cart?city=Pune`)).json()).data.grandTotalMinor;
const goCheckout = async (page) => { await page.goto(`${BASE}/checkout`, { waitUntil: "load" }); await page.waitForSelector("#co-email"); await fill(page); };

// start clean (re-runnable): no online gateway, no limit
await j(`/api/platform/shops/${shopId}/payment-configs/razorpay`, { method: "PUT", body: JSON.stringify({ enabled: false }) }, plat);
await j(`/api/platform/shops/${shopId}/entitlements`, { method: "PATCH", body: JSON.stringify({ gateways: { razorpay: false } }) }, plat);

// ======================= 1. no limit: COD works, shown as "Cash on delivery"
console.log("1 no limit");
await setLimit(null);
ok((await methods()).find((m) => m.provider === "manual")?.label === "Cash on delivery", "api label");
const before = (await orders()).length;
{
  const { page } = await newPage("J1");
  await cartWith(page, "classic-gold-ring");
  await goCheckout(page);
  const pay = page.locator("fieldset:has(legend:text('Payment'))");
  const txt = await pay.textContent();
  ok(/Cash on delivery/.test(txt) && !/Pay later|pay when we confirm/i.test(txt), "payment label: " + txt);
  ok(await page.locator("input[name=payment][value=manual]").isChecked(), "COD preselected");
  ok(!(await page.locator("input[name=payment][value=manual]").isDisabled()), "COD enabled");
  await page.screenshot({ path: `${SHOTS}/cod-1-nolimit.png`, fullPage: true });
  await page.click("button:has-text('Place order')");
  await page.waitForURL(/\/orders\//, { timeout: 20000 });
  await page.waitForSelector("text=Cash on delivery");
  ok(/Cash on delivery/.test(await page.locator("main").textContent()), "order page says Cash on delivery");
  await page.screenshot({ path: `${SHOTS}/cod-1-order.png`, fullPage: true });
}
ok((await orders()).length === before + 1, "order 1 created");
// a very big cart is fine without a limit (server side)
{
  const { page } = await newPage("J1b");
  await cartWith(page, "choker-necklace");
  const total = await cartTotal(page);
  const r = await page.request.post(`${BASE}/api/checkout`, { headers: { Origin: BASE }, data: { attemptId: crypto.randomUUID(), email: "big@example.test", name: "B", phone: "9876543210", shippingAddress: { name: "B", phone: "9876543210", line1: "1 Road", city: "Pune", postalCode: "411001" }, shippingMethodId: (await (await page.request.get(`${BASE}/api/cart?city=Pune`)).json()).data.shipping.quotes[0].methodId, paymentMethod: "manual", expectedTotalMinor: total } });
  ok(r.status() === 201 || r.status() === 200, "big COD order without a limit: " + r.status());
}

// ======================= 2. Super Admin sets the limit in the platform UI
console.log("2 super admin UI");
const LIMIT_RUPEES = 100000;
{
  const { page } = await newPage("PUI");
  await page.goto(`${PUI}/login`, { waitUntil: "load" });
  await page.fill('input[type=email]', "admin@platform.local"); await page.fill('input[type=password]', PW);
  await page.click('button[type=submit]');
  await page.waitForURL((u) => !/login/.test(u.pathname), { timeout: 15000 });
  await page.goto(`${PUI}/shops/${shopId}?tab=payments`, { waitUntil: "load" });
  await page.waitForSelector("text=Cash on delivery limit");
  ok(/Customers see this payment method as Cash on delivery/.test(await page.locator("main").textContent()), "hint visible");
  ok(/Leave empty for no limit/.test(await page.locator("main").textContent()), "empty = no limit hint");
  const input = page.locator('input[placeholder="No limit"]');
  ok((await input.inputValue()) === "", "empty by default");
  await input.fill("abc"); await page.click("button:has-text('Save limit')");
  await page.waitForSelector("text=Enter an amount like");
  ok(true, "invalid text refused client side");
  await input.fill("0"); await page.click("button:has-text('Save limit')");
  await page.waitForSelector("text=must be greater than zero");
  await input.fill(String(LIMIT_RUPEES)); await page.click("button:has-text('Save limit')");
  await page.waitForSelector("text=Cash on delivery limit saved");
  await page.screenshot({ path: `${SHOTS}/cod-2-platform.png`, fullPage: true });
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("text=Cash on delivery limit");
  ok((await page.locator('input[placeholder="No limit"]').inputValue()) === String(LIMIT_RUPEES), "persisted after reload");
}
ok((await methods()).find((m) => m.provider === "manual")?.maxOrderMinor === LIMIT_RUPEES * 100, "api shows limit");

// ======================= 3. big cart: message + server refusal (no online gateway)
console.log("3 big cart");
const before3 = (await orders()).length;
{
  const { page } = await newPage("J3");
  await cartWith(page, "choker-necklace");
  await goCheckout(page);
  const radio = page.locator("input[name=payment][value=manual]");
  ok(await radio.isDisabled(), "COD disabled above the limit");
  const body = await page.locator("fieldset:has(legend:text('Payment'))").textContent();
  ok(/This order is above the limit for cash on delivery\./.test(body), "no-online message: " + body);
  ok(!/support|contact|platform|plan/i.test(body), "no support wording");
  ok(await page.locator("button:has-text('Place order')").isDisabled(), "Place order disabled");
  await page.screenshot({ path: `${SHOTS}/cod-3-big-nogateway.png`, fullPage: true });
  // the server refuses even when the UI is bypassed
  const q = (await (await page.request.get(`${BASE}/api/cart?city=Pune`)).json()).data;
  const r = await page.request.post(`${BASE}/api/checkout`, { headers: { Origin: BASE }, data: { attemptId: crypto.randomUUID(), email: "bypass@example.test", name: "B", phone: "9876543210", shippingAddress: { name: "B", phone: "9876543210", line1: "1 Road", city: "Pune", postalCode: "411001" }, shippingMethodId: q.shipping.quotes[0].methodId, paymentMethod: "manual", expectedTotalMinor: q.grandTotalMinor } });
  const jr = await r.json();
  ok(jr.error?.status === 422 && jr.error?.code === "COD_LIMIT", `server refuses: ${r.status()} ${JSON.stringify(jr.error)?.slice(0, 200)}`);
  ok(!/support|contact|platform|plan/i.test(jr.error?.message || ""), "server message wording");
  // the backend itself, directly
  const direct = await j("/api/storefront/carts", { method: "POST", body: "{}", headers: { "X-Shop-Key": KEY } });
  ok(direct.status === 201, "direct cart created");
}
ok((await orders()).length === before3, "no order created by the refused attempts");

// ======================= 4. small cart under the limit works
console.log("4 small cart");
{
  const { page } = await newPage("J4");
  await cartWith(page, "classic-gold-ring");
  const total = await cartTotal(page);
  ok(total <= LIMIT_RUPEES * 100, "small total under limit " + fmt(total));
  await goCheckout(page);
  ok(!(await page.locator("input[name=payment][value=manual]").isDisabled()), "COD enabled under the limit");
  ok(!/above the limit|Please pay online/.test(await page.locator("fieldset:has(legend:text('Payment'))").textContent()), "no limit message under the limit");
  await page.click("button:has-text('Place order')");
  await page.waitForURL(/\/orders\//, { timeout: 20000 });
  ok(true, "small COD order placed");
}
ok((await orders()).length === before3 + 1, "small order created");

// ======================= 5. with an online gateway the message points to it
console.log("5 online gateway enabled");
await j(`/api/platform/shops/${shopId}/entitlements`, { method: "PATCH", body: JSON.stringify({ gateways: { razorpay: true } }) }, plat);
const rz = await j(`/api/platform/shops/${shopId}/payment-configs/razorpay`, { method: "PUT", body: JSON.stringify({ enabled: true, mode: "test", publicConfig: { keyId: "rzp_test_x" }, secrets: { keySecret: "secret_x", webhookSecret: "whsec_x" } }) }, plat);
ok(rz.status === 200, "razorpay configured (no real key): " + rz.status + JSON.stringify(rz.json)?.slice(0, 200));
{
  const { page } = await newPage("J5");
  await cartWith(page, "choker-necklace");
  await goCheckout(page);
  const body = await page.locator("fieldset:has(legend:text('Payment'))").textContent();
  ok(body.includes(`Cash on delivery is available up to ${fmt(LIMIT_RUPEES * 100)}. Please pay online for this order.`), "online message: " + body);
  ok(await page.locator("input[name=payment][value=manual]").isDisabled(), "COD disabled");
  ok(await page.locator("input[name=payment][value=razorpay]").isChecked(), "online method auto-selected");
  ok(!(await page.locator("button:has-text('Place order')").isDisabled()), "Place order enabled for online");
  await page.screenshot({ path: `${SHOTS}/cod-5-big-online.png`, fullPage: true });
}

// ======================= 6. the shop admin cannot see or change the limit
console.log("6 shop admin");
{
  const seen = [];
  const { page } = await newPage("SUI");
  page.on("response", async (r) => { if (r.url().includes("/api/") && (r.headers()["content-type"] || "").includes("json")) seen.push(await r.text().catch(() => "")); });
  await page.goto(`${SUI}/login`, { waitUntil: "load" });
  const slug = page.locator("input").first();
  if ((await page.locator("input").count()) > 2) await slug.fill(SLUG);
  await page.fill('input[type=email]', "owner@gold-demo.local"); await page.fill('input[type=password]', PW);
  await page.click('button[type=submit]');
  await page.waitForURL((u) => !/login/.test(u.pathname), { timeout: 15000 });
  let text = "";
  for (const path of ["/", "/settings", "/orders"]) {
    await page.goto(SUI + path, { waitUntil: "load" }); await page.waitForTimeout(1200);
    text += await page.locator("body").innerText();
  }
  ok(!/cash on delivery limit|maximum order value/i.test(text), "no limit setting visible in the shop admin pages");
  ok(seen.length > 3 && !seen.some((t) => /codMax/.test(t)), "no codMaxOrderMinor in any shop admin API response");
  await page.screenshot({ path: `${SHOTS}/cod-6-shopadmin-settings.png`, fullPage: true });
  const r = await j(`/api/platform/shops/${shopId}`, { method: "PATCH", body: JSON.stringify({ codMaxOrderMinor: 1 }) }, owner);
  ok([401, 403].includes(r.status), "owner token refused on the platform API: " + r.status);
  ok((await methods()).find((m) => m.provider === "manual")?.maxOrderMinor === LIMIT_RUPEES * 100, "limit unchanged");
}

// restore the scratch shop
await setLimit(null);
await browser.close();
console.log(`\n${pass} passed, ${fail} failed, ${errors.length} console/page errors`);
for (const e of errors) console.log("ERR:", e);
process.exit(fail || errors.length ? 1 : 0);
