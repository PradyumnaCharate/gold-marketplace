// Feature-flag behaviour on a SCRATCH stack: guestCheckout off, then customerAccounts off (and back).
// Run AFTER e2e-checkout.mjs (it changes the scratch shop's entitlements through the platform API, then restores them).
// env: BASE, API, SHOP_KEY, SHOP_SLUG, PLATFORM_PASSWORD (default ChangeMe-12345)
import { chromium } from "playwright";

const BASE = process.env.BASE || "http://localhost:3101";
const API = process.env.API || "http://localhost:4104";
const KEY = process.env.SHOP_KEY;
const SLUG = process.env.SHOP_SLUG || "gold-demo";
if (!KEY) throw new Error("SHOP_KEY required");
if (!/localhost|127\.0\.0\.1/.test(API) || /:4000\b/.test(API)) throw new Error("refusing: API must be the scratch backend");

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = async (path, init = {}, token) => {
  const r = await fetch(API + path, { ...init, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers || {}) } });
  return { status: r.status, json: await r.json().catch(() => null) };
};

const login = await j("/api/platform/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@platform.local", password: process.env.PLATFORM_PASSWORD || "ChangeMe-12345" }) });
const token = login.json?.data?.accessToken;
if (!token) throw new Error("platform login failed");
const shops = await j(`/api/platform/shops?q=${SLUG}`, {}, token);
const shop = (shops.json.data || []).find((s) => s.slug === SLUG);
if (!shop) throw new Error("shop not found");
const shopId = shop.id || shop._id;
const patch = (body) => j(`/api/platform/shops/${shopId}/entitlements`, { method: "PATCH", body: JSON.stringify(body) }, token);
const shopInfo = async () => (await (await fetch(`${API}/api/storefront/shop`, { headers: { "X-Shop-Key": KEY } })).json()).data;

const browser = await chromium.launch();
const errors = [];
async function waitFor(fn, label, page, ms = 150000) {
  const t = Date.now();
  for (;;) {
    try { if (await fn()) return true; } catch (e) { if (process.env.DEBUG_FLAGS) console.log("  retry:", String(e.message).split("\n")[0]); }
    if (Date.now() - t > ms) {
      ok(false, "timeout: " + label);
      if (page) console.log("  page said:", (await page.locator("main").innerText().catch(() => "?")).replace(/\s+/g, " ").slice(0, 200));
      return false;
    }
    await sleep(3000);
  }
}
async function guestWithCart() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${page.url()} ${m.text()}`); });
  const list = (await (await fetch(`${API}/api/storefront/products?pageSize=50`, { headers: { "X-Shop-Key": KEY } })).json()).data;
  const slug = list.find((x) => x.inStock && x.fromPriceMinor)?.slug;
  const p = (await (await fetch(`${API}/api/storefront/products/${slug}`, { headers: { "X-Shop-Key": KEY } })).json()).data;
  const variantId = p.variantId || p.variants[0].id || p.variants[0].variantId;
  const r = await page.request.post(`${BASE}/api/cart/items`, { data: { variantId, quantity: 1 }, headers: { Origin: BASE } });
  ok(r.status() === 200 && !(await r.json()).error, "cart add");
  return { ctx, page };
}

try {
  console.log("F1 guestCheckout off, accounts on");
  await patch({ customerAccounts: true, wishlist: true, guestCheckout: false });
  ok((await shopInfo()).entitlements.guestCheckout === false, "backend reports guestCheckout off");
  const { ctx, page } = await guestWithCart();
  await waitFor(async () => {
    await page.goto(`${BASE}/checkout`, { waitUntil: "load" });
    await page.waitForSelector(".empty, #co-email", { timeout: 8000 });
    return (await page.locator("h2:has-text('Log in to check out')").count()) === 1;
  }, "checkout asks to log in", page);
  ok((await page.locator("a:has-text('Log in')").count()) >= 1, "log in link offered");
  ok((await page.locator("#co-email").count()) === 0, "no guest form");
  // the backend itself refuses a guest order (nothing is created), whatever the page says
  const cart = await (await page.request.get(`${BASE}/api/cart`)).json();
  const res = await page.request.post(`${BASE}/api/checkout`, {
    headers: { Origin: BASE },
    data: { attemptId: crypto.randomUUID(), email: "flag-guest@example.test", name: "A", phone: "9876543210", shippingAddress: { line1: "1 Road", city: "Pune", postalCode: "411001" }, paymentMethod: "manual", expectedTotalMinor: cart.data.grandTotalMinor },
  });
  const body = await res.json();
  ok(body.error?.code === "LOGIN_REQUIRED", "backend refuses the guest order: " + body.error?.code);
  await ctx.close();

  console.log("F2 accounts off, guest checkout off");
  await patch({ customerAccounts: false });
  const info = await shopInfo();
  ok(info.entitlements.customerAccounts === false, "backend reports accounts off");
  const g2 = await guestWithCart();
  await waitFor(async () => {
    await g2.page.goto(`${BASE}/checkout`, { waitUntil: "load" });
    await g2.page.waitForSelector(".empty, #co-email", { timeout: 8000 });
    return (await g2.page.locator("h2:has-text('Checkout is not available')").count()) === 1;
  }, "checkout unavailable", g2.page);
  for (const path of ["/login", "/register", "/account", "/wishlist", "/forgot-password"]) {
    const r = await g2.page.goto(BASE + path, { waitUntil: "load" });
    ok(r.status() === 404, `${path} is 404 without accounts (${r.status()})`);
  }
  await g2.page.goto(BASE + "/shop", { waitUntil: "load" });
  ok((await g2.page.locator('a[aria-label="Log in"], a[aria-label="My account"]').count()) === 0, "no account link in the header");
  ok((await g2.page.locator(".card .heart").count()) === 0, "no hearts on cards");
  await g2.ctx.close();

  console.log("F3 guestCheckout on, accounts off");
  await patch({ guestCheckout: true });
  const g3 = await guestWithCart();
  await waitFor(async () => {
    await g3.page.goto(`${BASE}/checkout`, { waitUntil: "load" });
    await g3.page.waitForSelector(".empty, #co-email", { timeout: 8000 });
    return (await g3.page.locator("#co-email").count()) === 1;
  }, "guest form back", g3.page);
  ok((await g3.page.locator("a:has-text('Have an account')").count()) === 0 && (await g3.page.locator("text=Have an account?").count()) === 0, "no 'have an account' prompt");
  await g3.ctx.close();
} finally {
  await patch({ customerAccounts: true, guestCheckout: true, wishlist: true });
  const back = await shopInfo();
  ok(back.entitlements.customerAccounts && back.entitlements.guestCheckout && back.entitlements.wishlist, "entitlements restored");
}
console.log("console errors:", errors.length, errors.slice(0, 5));
console.log(`passed ${pass}, failed ${fail}`);
await browser.close();
process.exit(fail ? 1 : 0);
