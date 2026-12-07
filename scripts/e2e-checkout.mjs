// Part two end-to-end journeys (checkout, orders, accounts, wishlist, session security).
// Run ONLY against a scratch stack:  node scripts/e2e-checkout.mjs <shotsDir>
// env: BASE (storefront), API (backend), SHOP_KEY, SHOP_SLUG, OTP_LOG (backend stdout log: OTP mails), ADMIN_EMAIL, ADMIN_PASSWORD
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE || "http://localhost:3101";
const API = process.env.API || "http://localhost:4104";
const KEY = process.env.SHOP_KEY;
const SLUG = process.env.SHOP_SLUG || "gold-demo";
const OTP_LOG = process.env.OTP_LOG;
const SHOTS = process.argv[2] || "./shots";
const PW = "Sturdy-Pass-9871";
if (!KEY || !OTP_LOG) throw new Error("SHOP_KEY and OTP_LOG are required");
if (!/localhost|127\.0\.0\.1/.test(API) || /:4000\b/.test(API)) throw new Error("refusing: API must be the scratch backend, not the live one");
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; } else { fail++; console.log("FAIL:", m); } };
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = Date.now().toString(36);
const emailOf = (n) => `e2e-${n}-${run}@example.test`;
const sf = async (path, init = {}) => { const r = await fetch(`${API}/api/storefront${path}`, { ...init, headers: { "X-Shop-Key": KEY, "content-type": "application/json", ...(init.headers || {}) } }); return { status: r.status, json: await r.json().catch(() => null) }; };
const fmt = (m) => "₹" + (m % 100 === 0 ? (m / 100).toLocaleString("en-IN") : (m / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 }));

// ---- backend rate limit budget for auth endpoints (10 per minute per IP)
const authHits = [];
async function budget(n = 1) {
  for (;;) {
    const now = Date.now();
    while (authHits.length && now - authHits[0] > 61000) authHits.shift();
    if (authHits.length + n <= 8) break;
    await sleep(1500);
  }
  for (let i = 0; i < n; i++) authHits.push(Date.now());
}
function otpFor(email) {
  const txt = fs.readFileSync(OTP_LOG, "utf8");
  const re = new RegExp(`\\[email\\] to=${email.replace(/[.+]/g, "\\$&")} subject="[^"]*your code is (\\d{6})"`, "g");
  let m, last = null;
  while ((m = re.exec(txt))) last = m[1];
  return last;
}
async function waitOtp(email, after = null) {
  for (let i = 0; i < 40; i++) { const c = otpFor(email); if (c && c !== after) return c; await sleep(250); }
  throw new Error("no OTP mail for " + email);
}

// ---- admin
let adminToken;
async function admin(path, init = {}) {
  if (!adminToken) {
    const r = await fetch(`${API}/api/admin/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "owner@gold-demo.local", password: process.env.ADMIN_PASSWORD || "ChangeMe-12345", shopSlug: SLUG }) });
    adminToken = (await r.json()).data.accessToken;
  }
  const r = await fetch(`${API}/api/admin${path}`, { ...init, headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json", ...(init.headers || {}) } });
  return r.json();
}

const browser = await chromium.launch();
async function newPage(w = 1280, h = 900, label = "") {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${label} ${page.url()} ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`${label} ${page.url()} ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400 && !r.url().includes("/_next/image")) errors.push(`${label} HTTP ${r.status()} ${r.url()}`); });
  return { ctx, page };
}
const products = (await sf("/products?pageSize=50")).json.data;
const bySlug = (s) => products.find((p) => p.slug === s);
const variantOf = async (slug) => { const p = (await sf(`/products/${slug}`)).json.data; return p.variantId || p.variants[0].id || p.variants[0].variantId; };
async function addToCart(page, slug, qty = 1) {
  const variantId = await variantOf(slug);
  const r = await page.request.post(`${BASE}/api/cart/items`, { data: { variantId, quantity: qty }, headers: { Origin: BASE } });
  const j = await r.json();
  if (j.error) throw new Error("add to cart: " + JSON.stringify(j.error));
  return j.data;
}
const cartApi = async (page, q = "") => (await (await page.request.get(`${BASE}/api/cart${q}`)).json()).data;
async function fillContact(page, { email, name = "Asha Kulkarni", phone = "9876543210", line1 = "12 MG Road", postalCode = "411001", city = "Pune" } = {}) {
  if (email) await page.fill("#co-email", email);
  await page.fill("#co-name", name); await page.fill("#co-phone", phone);
  await page.fill("#co-line1", line1); await page.fill("#co-postalCode", postalCode);
  if (city !== undefined) { await page.fill("#co-city", city); await page.locator("#co-city").blur(); }
}
async function waitCityOk(page, city = "Pune", methods = true) { await page.waitForFunction((c) => document.querySelector("#co-city-status")?.textContent?.includes(`We deliver to ${c}`), city, { timeout: 10000 }); if (methods) await page.waitForSelector("input[name=shippingMethod]"); }
const cookieMap = async (ctx) => Object.fromEntries((await ctx.cookies()).map((c) => [c.name, c]));
const noOverflow = async (page, m) => { const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(o <= 0, `overflow ${o}px: ${m}`); };
async function resetStock(slug, n) {
  const inv = (await admin(`/inventory?pageSize=100`)).data.find((x) => x.productSlug === slug);
  const delta = n - inv.onHand;
  if (delta) await admin(`/variants/${inv.variantId}/inventory-adjustments`, { method: "POST", body: JSON.stringify({ delta, reason: "correction", note: "e2e reset" }) });
}
const orderCount = async (email) => (await admin(`/orders?q=${encodeURIComponent(email)}&pageSize=50`)).data.length;

// ======================================================================= J1 guest journey
console.log("J1 guest checkout");
await resetStock("classic-gold-ring", 5); await resetStock("stud-earrings", 15);
const guestEmail = emailOf("guest");
let guestOrderId, guestCart, guestCtx;
{
  const { ctx, page } = await newPage(1280, 900, "J1");
  guestCtx = ctx;
  await page.goto(`${BASE}/shop`, { waitUntil: "load" });
  await page.locator(".card h3 a").first().click();
  await page.waitForURL(/\/p\//);
  await page.locator("main .btns button").first().click();
  await page.waitForSelector(".toast");
  ok((await page.locator(".cnt").textContent()) === "1", "cart count 1");
  await addToCart(page, "stud-earrings", 1);
  await page.goto(`${BASE}/cart`, { waitUntil: "load" });
  await page.waitForSelector(".li");
  await page.click("text=Continue to checkout");
  await page.waitForURL(/checkout/);
  await page.waitForSelector("#co-email");
  ok((await page.locator('meta[name=robots]').getAttribute("content")).includes("noindex"), "checkout noindex");
  ok((await page.locator('script[type="application/ld+json"]').count()) === 0, "checkout has no JSON-LD");
  await page.screenshot({ path: `${SHOTS}/checkout-empty-1280.png`, fullPage: true });
  // Mumbai refused inline, the order cannot be placed
  await fillContact(page, { email: guestEmail, city: "Mumbai" });
  await page.waitForSelector("#co-city-err");
  ok((await page.locator("#co-city-err").textContent()) === "We currently deliver only in Pune.", "Mumbai message: " + (await page.locator("#co-city-err").textContent()));
  ok((await page.locator("#co-city").getAttribute("aria-invalid")) === "true", "city aria-invalid");
  let posted = false; page.on("request", (r) => { if (r.url().endsWith("/api/checkout") && r.method() === "POST") posted = true; });
  await page.click("button:has-text('Place order')"); await page.waitForTimeout(700);
  ok(!posted && /checkout/.test(page.url()), "Mumbai: no order posted");
  await page.screenshot({ path: `${SHOTS}/checkout-mumbai-1280.png`, fullPage: true });
  // Pune ok
  await page.fill("#co-city", "Pune"); await page.locator("#co-city").blur();
  await waitCityOk(page);
  ok((await page.locator("input[name=shippingMethod]").count()) === 1, "one delivery method");
  ok(await page.locator("input[name=payment][value=manual]").isChecked(), "manual payment preselected");
  // totals come from the backend cart
  const apiCart = await cartApi(page, "?city=Pune");
  guestCart = apiCart;
  const shown = await page.locator("table[aria-label='Order totals'] tr").last().textContent();
  ok(shown === "Total" + fmt(apiCart.grandTotalMinor), `total shown ${shown} vs ${fmt(apiCart.grandTotalMinor)}`);
  ok((await page.locator("button:has-text('Place order')").textContent()).includes(fmt(apiCart.grandTotalMinor)), "button shows total");
  // per-line breakdown rows
  ok((await page.locator(".sum details").count()) === apiCart.lines.length, "breakdown per line");
  await page.locator(".sum details summary").first().click();
  ok((await page.locator(".sum details table tr").first().textContent()).startsWith("Gold value"), "breakdown row Gold value");
  await page.fill("#co-note", "Please gift wrap");
  await page.screenshot({ path: `${SHOTS}/checkout-filled-1280.png`, fullPage: true });
  // double click: ONE order
  await page.locator("button:has-text('Place order')").dblclick();
  await page.waitForURL(/\/orders\/[a-f0-9]{24}/, { timeout: 20000 });
  guestOrderId = page.url().split("/orders/")[1];
  ok(!/token|tok=/.test(page.url()), "no token in URL");
  await page.waitForSelector("h1:has-text('Order #')");
  ok((await orderCount(guestEmail)) === 1, "double click created exactly one order");
  ok(/Order received|Placed/.test(await page.locator(".pill").first().textContent()), "status pill");
  ok((await page.locator(".tl li").count()) >= 3, "timeline steps");
  ok(/Order placed/.test(await page.locator(".tl li").first().textContent()), "timeline starts with placed");
  ok((await page.locator(".ord .li").count()) === apiCart.lines.length, "items listed");
  const tot = await page.locator("table[aria-label='Totals'] tr").last().textContent();
  ok(tot === "Total" + fmt(apiCart.grandTotalMinor), `order total ${tot} == cart total`);
  ok(/Pune/.test(await page.locator("address").textContent()), "address shown");
  ok((await page.locator('meta[name=robots]').getAttribute("content")).includes("noindex"), "order page noindex");
  ok((await page.locator('script[type="application/ld+json"]').count()) === 0, "order page has no JSON-LD");
  ok((await page.locator(".cnt").textContent()) === "0", "cart emptied");
  const ck = await cookieMap(ctx);
  ok(ck.gf_orders?.httpOnly && ck.gf_orders.sameSite === "Lax", "gf_orders cookie httpOnly Lax");
  ok(!ck.gf_cart && !ck.gf_cart_token, "cart cookies cleared");
  const jsCookies = await page.evaluate(() => document.cookie);
  ok(!jsCookies.includes("gf_orders") && !jsCookies.includes("gf_cart"), "no order/cart cookie visible to JS");
  await page.screenshot({ path: `${SHOTS}/order-confirmation-1280.png`, fullPage: true });
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("h1:has-text('Order #')");
  ok(true, "refresh keeps working");
  // admin view
  const list = (await admin(`/orders?q=${encodeURIComponent(guestEmail)}`)).data;
  const adminOrder = (await admin(`/orders/${list[0].id}`)).data;
  ok(adminOrder.totals.grandTotalMinor === apiCart.grandTotalMinor, "admin order total equals cart total");
  const it = adminOrder.items[0];
  ok(!!it.pricingSnapshot, "admin order line has pricingSnapshot");
  ok(Array.isArray(it.priceBreakdown) && it.priceBreakdown.length >= 3, "admin order line has breakdown");
  const sfOrder = (await (await page.request.get(`${BASE}/api/orders/${guestOrderId}`)).json()).data;
  ok(sfOrder.totals.grandTotalMinor === apiCart.grandTotalMinor, "storefront order total equals cart total");
  ok(!JSON.stringify(sfOrder).includes("pricingSnapshot") && !JSON.stringify(sfOrder).includes("formula") && !JSON.stringify(sfOrder).includes("costAmount"), "storefront order has no pricingSnapshot/formulas/cost");
  ok(!("accessTokenHash" in sfOrder) && !JSON.stringify(sfOrder).includes("orderToken"), "storefront order has no token fields");
  ok(adminOrder.status === "placed" && adminOrder.paymentMethod === "manual", "admin: placed + manual");
  // another browser cannot see it
  const other = await newPage(1280, 800, "J1b");
  await other.page.goto(`${BASE}/orders/${guestOrderId}`, { waitUntil: "load" });
  await other.page.waitForSelector("text=We can’t find this order");
  ok(true, "other guest cannot open the order");
  await other.ctx.addCookies([{ name: "gf_orders", value: JSON.stringify({ [guestOrderId]: "forged-token-forged-token-1234" }), url: BASE }]);
  const forged = await (await other.page.request.get(`${BASE}/api/orders/${guestOrderId}`)).json();
  ok(forged.error?.status === 404, "forged token refused");
  await other.ctx.close();
}

// ======================================================================= J2 out of stock
console.log("J2 out of stock");
{
  const A = await newPage(1280, 900, "J2a"), B = await newPage(1280, 900, "J2b");
  const slug = "classic-gold-ring"; // stock 5
  await addToCart(A.page, slug, 4); await addToCart(B.page, slug, 4);
  for (const [x, em] of [[A, emailOf("oosA")], [B, emailOf("oosB")]]) {
    await x.page.goto(`${BASE}/checkout`, { waitUntil: "load" });
    await x.page.waitForSelector("#co-email");
    await fillContact(x.page, { email: em });
    await waitCityOk(x.page, "Pune", x === A);
    if (x === A) { await x.page.click("button:has-text('Place order')"); await x.page.waitForURL(/\/orders\//, { timeout: 20000 }); }
    else {
      await x.page.click("button:has-text('Place order')");
      await x.page.waitForSelector(".problem .msg");
      const t = await x.page.locator(".problem .msg").textContent();
      ok(/Classic Gold Ring: only 1 left in stock \(you asked for 4\)/.test(t), "out of stock message: " + t);
      ok(/checkout/.test(x.page.url()), "stays on checkout");
      ok((await x.page.locator(".problem a:has-text('Review your cart')").count()) === 1, "review cart link");
      await x.page.waitForFunction(() => document.activeElement?.closest(".problem") !== null).catch(() => {});
      ok(await x.page.evaluate(() => document.activeElement?.closest(".problem") !== null), "focus moved to the problem message");
      await x.page.screenshot({ path: `${SHOTS}/checkout-out-of-stock.png`, fullPage: true });
      ok((await orderCount(emailOf("oosB"))) === 0, "no order for the refused attempt");
      // the shopper fixes the cart and the next attempt is a NEW attempt that succeeds
      await x.page.request.patch(`${BASE}/api/cart/items/${await variantOf(slug)}`, { data: { quantity: 1 }, headers: { Origin: BASE } });
      await x.page.reload({ waitUntil: "load" }); await x.page.waitForSelector("#co-email");
      await fillContact(x.page, { email: emailOf("oosB") }); await waitCityOk(x.page);
      await x.page.click("button:has-text('Place order')"); await x.page.waitForURL(/\/orders\//, { timeout: 20000 });
      ok((await orderCount(emailOf("oosB"))) === 1, "retry with fixed cart creates the order");
    }
  }
  await A.ctx.close(); await B.ctx.close();
}

// ======================================================================= J3 register -> verify -> claim -> checkout -> account orders
console.log("J3 new customer");
const custEmail = emailOf("cust");
let custOrderIds = [], reg;
{
  reg = await newPage(1280, 900, "J3");
  const { ctx, page } = reg;
  await addToCart(page, "stud-earrings", 1); // guest cart to be claimed
  await page.goto(`${BASE}/register?next=%2Fcheckout`, { waitUntil: "load" });
  await page.waitForSelector("#reg-email");
  // validation shown on submit, focus on first invalid field
  await page.click("button:has-text('Create account')");
  await page.waitForSelector("#reg-name-err");
  ok(await page.evaluate(() => document.activeElement?.id === "reg-name"), "first invalid field focused");
  ok((await page.locator("#reg-name").getAttribute("aria-describedby")).includes("reg-name-err"), "error linked by aria-describedby");
  await page.screenshot({ path: `${SHOTS}/register-errors.png` });
  await page.fill("#reg-name", "Meera Joshi"); await page.fill("#reg-email", custEmail); await page.fill("#reg-password", "short");
  await page.click("button:has-text('Create account')");
  await page.waitForSelector("#reg-password-err");
  await page.fill("#reg-password", PW);
  await budget(2);
  await page.click("button:has-text('Create account')");
  await page.waitForURL(/verify-email/);
  await page.waitForFunction(() => document.activeElement?.id === "ver-otp").catch(() => {});
  ok(await page.evaluate(() => document.activeElement?.id === "ver-otp"), "otp field focused");
  await page.fill("#ver-otp", "000000");
  await page.click("button:has-text('Verify and continue')");
  await page.waitForSelector(".msg.err");
  ok(/invalid|expired/i.test(await page.locator(".msg.err").first().textContent()), "wrong OTP refused: " + (await page.locator(".msg.err").first().textContent()));
  const code = await waitOtp(custEmail);
  await page.fill("#ver-otp", code);
  await budget();
  await page.click("button:has-text('Verify and continue')");
  await page.waitForURL(/\/checkout/, { timeout: 20000 });
  await page.waitForSelector("#co-name");
  ok(!(await page.locator("#co-email").count()), "logged in: no email field at checkout");
  ok(await page.locator('a[aria-label="My account"]').count() === 1, "header shows account link");
  // cookies
  const ck = await cookieMap(ctx);
  ok(ck.gf_at?.httpOnly && ck.gf_rt?.httpOnly && ck.gf_at.sameSite === "Lax" && ck.gf_rt.sameSite === "Lax", "session cookies httpOnly + Lax");
  ok(ck.gf_at.secure && ck.gf_rt.secure, "session cookies Secure (production build)");
  ok(!ck.gf_in.httpOnly && ck.gf_in.value === "1", "gf_in is the only script-readable session hint");
  ok(ck.gf_in && !ck.gf_in.httpOnly && ck.gf_in.value === "1", "flag cookie is a plain 1");
  const js = await page.evaluate(() => document.cookie);
  ok(!js.includes("gf_at") && !js.includes("gf_rt") && !/eyJ/.test(js) && !js.includes(ck.gf_rt.value), "document.cookie has no token: " + js);
  ok(!(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).match(/eyJ|gf_rt/), "no token in web storage");
  ok(!ck.gf_cart_token, "cart token cookie dropped after claim");
  ok((await page.locator(".sum .li").count()) === 1, "claimed cart is still there at checkout");
  await fillContact(page, { name: "Meera Joshi" });
  await waitCityOk(page);
  await page.screenshot({ path: `${SHOTS}/checkout-customer-1280.png`, fullPage: true });
  await page.click("button:has-text('Place order')");
  await page.waitForURL(/\/orders\//, { timeout: 20000 });
  custOrderIds.push(page.url().split("/orders/")[1]);
  await page.waitForSelector("h1:has-text('Order #')");
  ok(!(await cookieMap(ctx)).gf_orders, "no guest order cookie for a customer order");
  await page.goto(`${BASE}/account/orders`, { waitUntil: "load" });
  await page.waitForSelector(".orders .ono");
  ok((await page.locator(".orders .ono").count()) === 1, "order listed in /account/orders");
  await page.screenshot({ path: `${SHOTS}/account-orders-1280.png`, fullPage: true });
  await page.locator(".orders .ono").click();
  await page.waitForSelector("h1:has-text('Order #')");
  ok(true, "customer opens the order from the list (session)");
  // another customer cannot read it
}

// ======================================================================= J4 session: refresh, reuse, logout
console.log("J4 session");
{
  const { ctx, page } = reg;
  await page.goto(`${BASE}/account`, { waitUntil: "load" });
  await page.waitForSelector("#pf-email");
  const before = await cookieMap(ctx);
  // access token gone (as if it expired): refreshed transparently
  await ctx.clearCookies({ name: "gf_at" });
  await sleep(1100); // a token minted within the same second would be byte-identical
  await budget();
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#pf-email");
  const after = await cookieMap(ctx);
  ok(after.gf_at && after.gf_at.value !== before.gf_at.value, "access token re-issued after expiry");
  ok(after.gf_rt.value !== before.gf_rt.value, "refresh token rotated");
  // several parallel calls with the access token gone: one refresh, all succeed
  await ctx.clearCookies({ name: "gf_at" });
  await budget();
  const rts = await page.evaluate(async () => (await Promise.all(["/api/account/addresses", "/api/auth/session", "/api/account/orders", "/api/wishlist"].map((u) => fetch(u).then((r) => r.json())))).map((j) => !!j.data));
  ok(rts.every(Boolean), "parallel requests share one refresh: " + rts.join(","));
  ok((await page.locator("#pf-email").count()) === 1, "still signed in");
  // a stale (already used) refresh token ends the session instead of looping
  const oldRt = before.gf_rt.value;
  await sleep(16000); // beyond the 15 s grace window for requests already in flight with the old token
  const probe = await newPage(1280, 800, "J4p");
  await probe.ctx.addCookies([{ name: "gf_rt", value: oldRt, url: BASE, httpOnly: true, sameSite: "Lax" }, { name: "gf_in", value: "1", url: BASE }]);
  await budget();
  const sess = await (await probe.page.request.get(`${BASE}/api/auth/session`)).json();
  ok(sess.data?.customer === null, "reused refresh token: no session");
  const pc = await cookieMap(probe.ctx);
  ok(!pc.gf_rt && !pc.gf_at, "reused refresh token: cookies cleared");
  await probe.ctx.close();
  // reuse detection killed the family on the backend: the live session is dead too (documented backend behaviour)
  await ctx.clearCookies({ name: "gf_at" });
  await budget();
  await page.goto(`${BASE}/account`, { waitUntil: "load" });
  await page.waitForURL(/\/login\?next=%2Faccount/, { timeout: 15000 });
  ok(true, "after token-theft detection the visitor is sent to log in (and back afterwards)");
}

// ======================================================================= J5 login, wrong password, open redirect, logout
console.log("J5 login/logout");
let loginPage;
{
  loginPage = await newPage(1280, 900, "J5");
  const { ctx, page } = loginPage;
  await page.goto(`${BASE}/login?next=%2Faccount%2Faddresses`, { waitUntil: "load" });
  await page.fill("#login-email", custEmail); await page.fill("#login-password", "Wrong-password-1");
  await budget(); await page.click("button:has-text('Log in')");
  await page.waitForSelector(".msg.err");
  ok((await page.locator(".msg.err").first().textContent()) === "Invalid email or password", "wrong password message");
  await page.screenshot({ path: `${SHOTS}/login-wrong-password.png` });
  await page.fill("#login-password", PW);
  await budget(); await page.click("button:has-text('Log in')");
  await page.waitForURL(/\/account\/addresses/, { timeout: 15000 });
  ok(true, "login returns to ?next");
  // open redirect refused
  const rt1 = (await cookieMap(ctx)).gf_rt.value, at1 = (await cookieMap(ctx)).gf_at.value;
  await page.click("button:has-text('Log out')");
  await page.waitForURL(`${BASE}/`);
  const ck = await cookieMap(ctx);
  ok(!ck.gf_at && !ck.gf_rt && !ck.gf_in, "logout clears session cookies");
  ok(await page.locator('a[aria-label="Log in"]').count() === 1, "header back to Log in");
  await budget();
  const rr = await fetch(`${API}/api/storefront/auth/refresh`, { method: "POST", headers: { "X-Shop-Key": KEY, "content-type": "application/json" }, body: JSON.stringify({ refreshToken: rt1 }) });
  ok(rr.status === 401, "old refresh token revoked server-side after logout: " + rr.status);
  void at1;
  await page.goto(`${BASE}/account`, { waitUntil: "load" });
  await page.waitForURL(/\/login\?next=%2Faccount/);
  ok(true, "/account redirects guests to login");
  await page.goto(`${BASE}/login?next=%2F%2Fevil.example`, { waitUntil: "load" });
  await page.fill("#login-email", custEmail); await page.fill("#login-password", PW);
  await budget(); await page.click("button:has-text('Log in')");
  await page.waitForURL(`${BASE}/account`, { timeout: 15000 });
  ok(true, "protocol-relative next falls back to /account");
}

// ======================================================================= J6 addresses
console.log("J6 addresses");
{
  const { page } = loginPage;
  await page.goto(`${BASE}/account/addresses`, { waitUntil: "load" });
  await page.waitForSelector("text=You have no saved addresses yet.");
  await page.click("button:has-text('Add an address')");
  await page.fill("#ad-line1", "7 FC Road"); await page.fill("#ad-city", "Pune"); await page.fill("#ad-postalCode", "411004"); await page.fill("#ad-name", "Meera Joshi");
  await page.click("button:has-text('Save address')");
  await page.waitForSelector(".addrs li");
  ok((await page.locator(".addrs li").count()) === 1, "address added");
  await page.click("button:has-text('Edit')");
  await page.fill("#ad-line1", "9 FC Road"); await page.click("button:has-text('Save address')");
  await page.waitForSelector("text=9 FC Road");
  ok(true, "address edited");
  await page.click("button:has-text('Add an address')");
  await page.fill("#ad-line1", "3 JM Road"); await page.fill("#ad-city", "Pune"); await page.fill("#ad-postalCode", "411005");
  await page.click("button:has-text('Save address')");
  await page.waitForFunction(() => document.querySelectorAll(".addrs li").length === 2);
  await page.locator(".addrs li").nth(1).locator("button:has-text('Make default')").click();
  await page.waitForFunction(() => document.querySelectorAll(".addrs li")[1]?.textContent?.includes("Default"));
  ok(true, "default address changed");
  await page.screenshot({ path: `${SHOTS}/account-addresses-1280.png`, fullPage: true });
  // checkout preselects the default saved address
  await addToCart(page, "hoop-earrings", 1);
  await page.goto(`${BASE}/checkout`, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector("#co-line1")?.value === "3 JM Road");
  ok(true, "checkout prefilled from the default saved address");
  await page.request.delete(`${BASE}/api/cart/items/${await variantOf("hoop-earrings")}`, { headers: { Origin: BASE } });
  // delete (two steps)
  await page.goto(`${BASE}/account/addresses`, { waitUntil: "load" });
  await page.waitForSelector(".addrs li");
  await page.locator(".addrs li").first().locator("button:has-text('Delete')").click();
  await page.locator(".addrs li").first().locator("button:has-text('Confirm delete')").click();
  await page.waitForFunction(() => document.querySelectorAll(".addrs li").length === 1);
  ok(true, "address deleted");
  // profile
  await page.goto(`${BASE}/account`, { waitUntil: "load" });
  await page.fill("#pf-phone", "9000000001"); await page.click("button:has-text('Save changes')");
  await page.waitForSelector("text=Your details are saved.");
  await page.reload({ waitUntil: "load" }); await page.waitForSelector("#pf-phone");
  ok((await page.inputValue("#pf-phone")) === "9000000001", "profile saved");
}

// ======================================================================= J7 wishlist
console.log("J7 wishlist");
{
  const g = await newPage(1280, 900, "J7");
  await g.page.goto(`${BASE}/p/rope-chain`, { waitUntil: "load" });
  await g.page.waitForSelector("button.heart");
  await g.page.click("button.heart.wide");
  await g.page.waitForSelector("dialog.authm[open]");
  ok(new URL(g.page.url()).pathname === "/p/rope-chain", "guest heart -> sign-in modal over the product page (no navigation)");
  await g.page.fill("dialog.authm #login-email", custEmail); await g.page.fill("dialog.authm #login-password", PW);
  await budget(); await g.page.click("dialog.authm form >> button:has-text('Log in')");
  await g.page.waitForFunction(() => !document.querySelector("dialog.authm[open]"), null, { timeout: 15000 });
  ok(new URL(g.page.url()).pathname === "/p/rope-chain", "still on the product after login");
  // the heart the guest pressed is applied right after signing in (no second click needed)
  await g.page.waitForSelector("button.heart.wide[aria-pressed=true]", { timeout: 15000 });
  ok(true, "heart on the product page was applied after the modal login");
  // card heart in the listing
  await g.page.goto(`${BASE}/shop`, { waitUntil: "load" });
  await g.page.waitForSelector(".card .heart");
  await g.page.waitForFunction(() => document.querySelectorAll(".card .heart[aria-pressed=true]").length === 1);
  ok(true, "listing shows the saved piece");
  await g.page.locator(".card .heart").first().click();
  await g.page.waitForFunction(() => document.querySelectorAll(".card .heart[aria-pressed=true]").length === 2);
  await g.page.goto(`${BASE}/wishlist`, { waitUntil: "load" });
  await g.page.waitForSelector(".wl li");
  ok((await g.page.locator(".wl li").count()) === 2, "wishlist lists 2");
  await g.page.screenshot({ path: `${SHOTS}/wishlist-1280.png`, fullPage: true });
  await g.page.locator(".wl li").first().locator("button:has-text('Remove')").click();
  await g.page.waitForFunction(() => document.querySelectorAll(".wl li").length === 1);
  ok(true, "removed from wishlist");
  await g.page.locator(".wl li").first().locator("button:has-text('Move to cart')").click();
  await g.page.waitForSelector("text=Your wishlist is empty");
  ok((await g.page.locator(".cnt").textContent()) !== "0", "moved to cart");
  const c = await cartApi(g.page);
  ok(c.lines.length >= 1, "cart has the moved piece");
  await g.page.request.delete(`${BASE}/api/cart/items/${c.lines[0].variantId}`, { headers: { Origin: BASE } });
  await g.ctx.close();
}

// ======================================================================= J8 forgot / reset
console.log("J8 forgot/reset");
{
  const { page } = await newPage(1280, 900, "J8");
  await page.goto(`${BASE}/forgot-password`, { waitUntil: "load" });
  const prev = otpFor(custEmail);
  await page.fill("#fp-email", custEmail); await budget(); await page.click("button:has-text('Send code')");
  await page.waitForURL(/reset-password/);
  const code = await waitOtp(custEmail, prev);
  await page.fill("#rp-otp", "111111"); await page.fill("#rp-newPassword", "Brand-New-Pass-5521");
  await budget(); await page.click("button:has-text('Set new password')");
  await page.waitForSelector(".msg.err");
  ok(/invalid|expired/i.test(await page.locator(".msg.err").first().textContent()), "wrong reset code refused");
  await page.fill("#rp-otp", code); await budget(); await page.click("button:has-text('Set new password')");
  await page.waitForURL(/login\?reset=1/);
  await page.waitForSelector("text=Password updated.");
  await page.fill("#login-email", custEmail); await page.fill("#login-password", PW);
  await budget(); await page.click("button:has-text('Log in')");
  await page.waitForSelector(".msg.err");
  ok((await page.locator(".msg.err").first().textContent()) === "Invalid email or password", "old password no longer works");
  await page.fill("#login-password", "Brand-New-Pass-5521");
  await budget(); await page.click("button:has-text('Log in')");
  await page.waitForURL(`${BASE}/account`, { timeout: 15000 });
  ok(true, "new password works");
}

// ======================================================================= J9 CSRF
console.log("J9 CSRF");
{
  const { ctx, page } = await newPage(1280, 800, "J9");
  const targets = [["POST", "/api/auth/login", { email: "a@b.co", password: "x" }], ["POST", "/api/checkout", {}], ["POST", "/api/cart/items", { variantId: "6b100a60cf919cd47ccc29d2", quantity: 1 }], ["POST", "/api/auth/logout", {}], ["PATCH", "/api/account/profile", { name: "x" }], ["POST", "/api/wishlist/items", { slug: "x" }], ["POST", "/api/auth/google", { idToken: "x".repeat(20) }], ["POST", "/api/auth/register", {}]];
  for (const [m, u, body] of targets) {
    const evil = await page.request.fetch(BASE + u, { method: m, data: body, headers: { Origin: "http://evil.example" } });
    ok(evil.status() === 403, `${m} ${u} cross-origin -> ${evil.status()}`);
    const none = await page.request.fetch(BASE + u, { method: m, data: body });
    ok(none.status() === 403, `${m} ${u} without Origin -> ${none.status()}`);
    ok(/no-store/.test(evil.headers()["cache-control"] || ""), `${u} no-store`);
  }
  const good = await page.request.post(BASE + "/api/auth/login", { data: { email: "nobody@example.test", password: "x" }, headers: { Origin: BASE } });
  ok(good.status() === 200 && (await good.json()).error?.code === "UNAUTHENTICATED", "same-origin request reaches the API");
  const bad = await page.request.post(BASE + "/api/auth/login", { data: { email: "nope", extra: 1 }, headers: { Origin: BASE } });
  ok(bad.status() === 400, "zod validation rejects a bad body (400)");
  const get = await page.request.get(BASE + "/api/cart");
  ok(/no-store/.test(get.headers()["cache-control"] || ""), "GET handlers are no-store");
  void ctx;
  // an actual cross-origin page cannot post either: simulate from another origin in the browser
  const rogue = await browser.newContext(); const rp = await rogue.newPage();
  await rp.route("http://evil.example/**", (r) => r.fulfill({ contentType: "text/html", body: "<html><body>evil</body></html>" }));
  await rp.goto("http://evil.example/x");
  const res = await rp.evaluate(async (base) => { try { const r = await fetch(base + "/api/cart/items", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ variantId: "6b100a60cf919cd47ccc29d2", quantity: 1 }), mode: "no-cors", credentials: "include" }); return r.type; } catch (e) { return "blocked"; } }, BASE);
  ok(["opaque", "blocked"].includes(res), "cross-site browser fetch is opaque or blocked");
  const cartAfter = await (await fetch(`${BASE}/api/cart`)).json();
  ok(cartAfter.data.lines.length === 0, "cross-site POST did not touch a cart");
  await rogue.close();
}

// ======================================================================= J10 keyboard-only checkout
console.log("J10 keyboard-only");
{
  const k = await newPage(1280, 900, "J10");
  await addToCart(k.page, "twisted-band-ring", 1);
  await k.page.goto(`${BASE}/checkout`, { waitUntil: "load" });
  await k.page.waitForSelector("#co-email");
  await k.page.waitForSelector("input[name=shippingMethod]");
  await k.page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  const idOf = () => k.page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute("name") || document.activeElement?.tagName);
  let guard = 0;
  while ((await idOf()) !== "co-email" && guard++ < 60) await k.page.keyboard.press("Tab");
  ok((await idOf()) === "co-email", "reached the email field by Tab");
  const seq = [["co-email", emailOf("kbd")], ["co-name", "Kiran Patil"], ["co-phone", "9812345678"], ["co-line1", "5 Baner Road"], ["co-line2", ""], ["co-city", null], ["co-postalCode", "411045"], ["co-region", ""]];
  for (const [id, val] of seq) {
    ok((await idOf()) === id, `tab order: ${id} (got ${await idOf()})`);
    if (val) await k.page.keyboard.type(val);
    await k.page.keyboard.press("Tab");
    if (id === "co-email") { ok((await k.page.evaluate(() => document.activeElement?.textContent)) === "Log in", "tab passes the Log in link"); await k.page.keyboard.press("Tab"); }
  }
  ok((await idOf()) === "shippingMethod", "tab reaches the delivery method radio (got " + (await idOf()) + ")");
  await k.page.keyboard.press("Space");
  await k.page.keyboard.press("Tab");
  ok((await idOf()) === "payment", "tab reaches the payment radio");
  await k.page.keyboard.press("Space");
  await k.page.keyboard.press("Tab"); // note
  await k.page.keyboard.type("Keyboard only");
  // coupon input (summary) then the Place order button is before it in DOM order: shift back to the button
  await k.page.keyboard.press("Tab");
  ok((await k.page.evaluate(() => document.activeElement?.textContent || "")).includes("Place order"), "tab reaches Place order");
  const outline = await k.page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  ok(outline !== "none", "focus outline visible on the submit button");
  await k.page.keyboard.press("Enter");
  await k.page.waitForURL(/\/orders\//, { timeout: 20000 });
  ok(true, "order placed with the keyboard only");
  await k.ctx.close();
}

// ======================================================================= J11 more orders + pagination + other customer
console.log("J11 pagination and isolation");
{
  const { ctx, page } = await newPage(1280, 900, "J11");
  await page.goto(`${BASE}/login`, { waitUntil: "load" });
  await page.fill("#login-email", custEmail); await page.fill("#login-password", "Brand-New-Pass-5521");
  await budget(); await page.click("button:has-text('Log in')");
  await page.waitForURL(`${BASE}/account`, { timeout: 15000 });
  const addr = { line1: "3 JM Road", city: "Pune", postalCode: "411005", name: "Meera", phone: "9000000001" };
  const methodId = (await cartApi(page, "?city=Pune")).shipping?.quotes?.[0]?.methodId;
  void methodId;
  for (let i = 0; i < 11; i++) {
    await addToCart(page, "stud-earrings", 1);
    const c = await cartApi(page, "?city=Pune");
    const r = await page.request.post(`${BASE}/api/checkout`, { headers: { Origin: BASE }, data: { attemptId: crypto.randomUUID(), name: "Meera", phone: "9000000001", shippingAddress: addr, shippingMethodId: c.shipping.selectedMethodId || c.shipping.quotes[0].methodId, paymentMethod: "manual", expectedTotalMinor: c.grandTotalMinor } });
    const j = await r.json();
    if (j.error) { ok(false, "bulk checkout " + JSON.stringify(j.error)); break; }
    custOrderIds.push(j.data.orderId);
  }
  await page.goto(`${BASE}/account/orders`, { waitUntil: "load" });
  await page.waitForSelector(".orders .ono");
  ok((await page.locator(".orders .ono").count()) === 10, "10 per page");
  ok(/Page 1 of 2/.test(await page.locator(".pager").textContent()), "pager shows Page 1 of 2");
  await page.click(".pager a:has-text('Next')");
  await page.waitForURL(/page=2/);
  await page.waitForSelector(".orders .ono");
  ok(/Page 2 of 2/.test(await page.locator(".pager").textContent()) && (await page.locator(".orders .ono").count()) === 2, "page 2 has the rest");
  await page.screenshot({ path: `${SHOTS}/account-orders-page2.png`, fullPage: true });
  // customer B (new account) cannot read customer A's order
  const bEmail = emailOf("custb");
  await budget(2);
  await sf("/auth/register", { method: "POST", body: JSON.stringify({ email: bEmail, name: "B", password: PW }) });
  const codeB = await waitOtp(bEmail);
  await budget();
  const { ctx: cb, page: pb } = await newPage(1280, 800, "J11b");
  await pb.goto(`${BASE}/verify-email?email=${encodeURIComponent(bEmail)}`, { waitUntil: "load" });
  await pb.fill("#ver-otp", codeB); await pb.click("button:has-text('Verify and continue')");
  await pb.waitForURL(`${BASE}/account`, { timeout: 15000 });
  const res = await (await pb.request.get(`${BASE}/api/orders/${custOrderIds[0]}`)).json();
  ok(res.error?.status === 404, "customer B cannot read customer A's order");
  await pb.goto(`${BASE}/orders/${custOrderIds[0]}`, { waitUntil: "load" });
  await pb.waitForSelector("text=We can’t find this order");
  await cb.close(); void ctx;
}

// ======================================================================= J12 responsive, a11y basics
console.log("J12 responsive");
{
  const email = custEmail;
  for (const w of [360, 390, 768, 1280]) {
    const { ctx, page } = await newPage(w, 900, `w${w}`);
    for (const p of ["/login", "/register", "/forgot-password", "/verify-email?email=a%40b.co", "/reset-password"]) { await page.goto(BASE + p, { waitUntil: "load" }); await noOverflow(page, `${p} @${w}`); }
    await addToCart(page, "jhumka-earrings", 1);
    await page.goto(`${BASE}/checkout`, { waitUntil: "load" }); await page.waitForSelector("input[name=shippingMethod]"); await noOverflow(page, `/checkout @${w}`);
    await page.screenshot({ path: `${SHOTS}/checkout-${w}.png`, fullPage: true });
    await page.goto(`${BASE}/orders/${guestOrderId}`, { waitUntil: "load" }); // guest of another context: not found page
    await noOverflow(page, `/orders (not found) @${w}`);
    await ctx.addCookies(await guestCtx.cookies());
    await page.goto(`${BASE}/orders/${guestOrderId}`, { waitUntil: "load" }); await page.waitForSelector("h1:has-text('Order #')"); await noOverflow(page, `/orders/id @${w}`);
    await page.screenshot({ path: `${SHOTS}/order-${w}.png`, fullPage: true });
    await page.goto(`${BASE}/login`, { waitUntil: "load" });
    await page.fill("#login-email", email); await page.fill("#login-password", "Brand-New-Pass-5521");
    await budget(); await page.click("button:has-text('Log in')"); await page.waitForURL(`${BASE}/account`, { timeout: 15000 });
    for (const p of ["/account", "/account/addresses", "/account/orders", "/wishlist"]) { await page.goto(BASE + p, { waitUntil: "load" }); await page.waitForSelector("main h1"); await page.waitForTimeout(500); await noOverflow(page, `${p} @${w}`); }
    if (w === 360) { await page.goto(`${BASE}/account/orders`, { waitUntil: "load" }); await page.waitForSelector(".orders .ono"); await page.screenshot({ path: `${SHOTS}/account-orders-360.png`, fullPage: true }); }
    await ctx.close();
  }
}

// ======================================================================= J13 rate limit message
console.log("J13 rate limit");
{
  await sleep(61000); authHits.length = 0;
  const { page } = await newPage(1280, 800, "J13");
  await page.goto(`${BASE}/login`, { waitUntil: "load" });
  let msg = "";
  for (let i = 0; i < 13 && !/Too many/.test(msg); i++) {
    await page.fill("#login-email", "ratelimit@example.test"); await page.fill("#login-password", "wrong-" + i);
    await page.click("button:has-text('Log in')");
    await page.waitForFunction(() => document.querySelector(".msg.err")?.textContent, null, { timeout: 8000 }).catch(() => {});
    msg = (await page.locator(".msg.err").first().textContent().catch(() => "")) || "";
    await page.waitForTimeout(150);
  }
  ok(/Too many requests/.test(msg), "rate limit message shown plainly: " + msg);
  await page.screenshot({ path: `${SHOTS}/login-rate-limited.png` });
}

console.log("console/network errors:", errors.length, errors.slice(0, 8));
console.log(`passed ${pass}, failed ${fail}`);
await browser.close();
process.exit(fail || errors.length ? 1 : 0);
