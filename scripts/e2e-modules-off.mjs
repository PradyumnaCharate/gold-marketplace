// Every part-three module switched off through the platform API: nothing of them may be reachable or visible, then switched on again.
// Scratch stack only. env: BASE API SHOP_KEY OTP_LOG PLATFORM_PASSWORD
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE || "http://localhost:3102";
const API = process.env.API || "http://localhost:4112";
const OTP_LOG = process.env.OTP_LOG;
const PLAT_PW = process.env.PLATFORM_PASSWORD || "Scratch-Pass-12345";
const PW = "Sturdy-Pass-9871";
if (!OTP_LOG) throw new Error("OTP_LOG is required");
if (!/localhost|127\.0\.0\.1/.test(API) || /:4000\b/.test(API)) throw new Error("refusing: API must be the scratch backend");

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MODULES = ["tryOn", "cast", "homeTry", "contentPages"];
const platform = async (path, init = {}) => {
  for (let i = 0; i < 30 && !platform.tok; i++) { // the login is rate limited per IP: wait it out
    platform.tok = (await (await fetch(`${API}/api/platform/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "admin@platform.local", password: PLAT_PW }) })).json()).data?.accessToken;
    if (!platform.tok) await sleep(5000);
  }
  return (await fetch(`${API}/api/platform${path}`, { ...init, headers: { authorization: `Bearer ${platform.tok}`, "content-type": "application/json" } })).json();
};
const shops = (await platform("/shops?pageSize=50")).data;
const shop = (shops.items || shops).find((s) => s.slug === "gold-demo");
const sid = shop.id || shop._id;
const setAll = (v) => platform(`/shops/${sid}/entitlements`, { method: "PATCH", body: JSON.stringify(Object.fromEntries(MODULES.map((m) => [m, v]))) });
const text = async (u) => { const r = await fetch(BASE + u, { redirect: "manual" }); return { status: r.status, body: await r.text() }; };
// the shop settings are cached 60 s, pages 60 s on top, the sitemap 5 minutes: every check waits for its own cache
const eventually = async (what, fn, ms = 420000) => { const t0 = Date.now(); let last; for (;;) { try { last = await fn(); if (last === true) return ok(true, what); } catch (e) { last = String(e); } if (Date.now() - t0 > ms) return ok(false, `${what} (last: ${last})`); await sleep(5000); } };
const waitFor = async (fn, what, ms = 300000) => { const t0 = Date.now(); for (;;) { try { if (await fn()) return true; } catch {} if (Date.now() - t0 > ms) { console.log("TIMEOUT waiting for", what); return false; } await sleep(5000); } };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

// a customer, while the modules are still on
const email = `off-${Date.now().toString(36)}@example.test`;
await page.goto(BASE + "/register");
await page.getByLabel(/name/i).first().fill("Off Test");
await page.getByLabel(/email/i).fill(email);
await page.getByLabel(/password/i).fill(PW);
await page.getByRole("button", { name: /create account|register|sign up/i }).click();
await page.waitForURL(/verify-email/);
let code = null;
for (let i = 0; i < 40 && !code; i++) { const m = [...fs.readFileSync(OTP_LOG, "utf8").matchAll(new RegExp(`to=${email.replace(/[.+]/g, "\\$&")} subject="[^"]*code is (\\d{6})"`, "g"))].pop(); code = m?.[1]; if (!code) await sleep(250); }
await page.getByLabel(/code/i).fill(code);
await page.getByRole("button", { name: /verify|confirm/i }).click();
await page.waitForURL((u) => !/verify-email|register/.test(u.pathname));
await page.goto(BASE + "/account/previews");
ok(await page.getByRole("heading", { name: "My previews" }).waitFor({ timeout: 15000 }).then(() => true, () => false), "before: My previews works");

try {
  await setAll(false);
  console.log("modules off; waiting for the caches (up to 5 minutes)...");
  await eventually("/try-at-home is 404", async () => (await text("/try-at-home")).status === 404);
  await eventually("booking page is 404", async () => (await text("/try-at-home/booking/6b100a5bcf919cd47ccc27f3")).status === 404);
  await eventually("content page is 404", async () => (await text("/hallmark-guide")).status === 404);
  await eventually("page redirect is 404", async () => (await text("/old-hallmark")).status === 404);
  await eventually("nested page is 404", async () => (await text("/policies/shipping")).status === 404);
  await eventually("cast receiver is 404", async () => (await text("/cast/receiver")).status === 404);
  await eventually("product page has no try-on, cast or shortlist", async () => !/Try it on|Cast to TV|Full screen|try-at-home shortlist|tryon-box/.test((await text("/p/stud-earrings")).body));
  await eventually("home page has no try-at-home link or band", async () => !/try-at-home|Try at home|Book a home visit/.test((await text("/")).body));
  await eventually("no page links in header or footer", async () => !/Hallmark guide|Jewellery care|Privacy policy/.test((await text("/")).body));
  await eventually("sitemap has none of them", async () => !/try-at-home|hallmark-guide|\/care|privacy/.test((await text("/sitemap/0.xml")).body));
  await eventually("llms.txt has none of them", async () => !/## Pages|try-at-home/.test((await text("/llms.txt")).body));
  await eventually("llms-full.txt has none of them", async () => !/## Pages|try-at-home/.test((await text("/llms-full.txt")).body));
  for (const u of ["/account/previews", "/account/bookings"]) await eventually(`${u} is 404 for a logged-in customer`, async () => (await page.goto(BASE + u)).status() === 404);
  await eventually("account menu has no My previews / Home visits", async () => { await page.goto(BASE + "/account"); await page.getByRole("heading", { name: "My account" }).waitFor(); const tabs = await page.locator("aside nav a").allInnerTexts(); return !tabs.includes("My previews") && !tabs.includes("Home visits"); });
  // BFF answers with a plain refusal, never data
  for (const [m, u, b] of [["GET", "/api/tryon/quota"], ["GET", "/api/home-try/config"], ["GET", "/api/home-try/slots"], ["POST", "/api/cast/sign", { type: "product", slug: "stud-earrings" }]]) {
    let j;
    await eventually(`${u} refused`, async () => { const r = await page.request.fetch(BASE + u, { method: m, headers: { Origin: BASE }, ...(b ? { data: b } : {}) }); j = await r.json(); return !!j.error && !j.data; });
    ok(!/plan|platform|upgrade|support|contact/i.test(j?.error?.message || ""), `${u} message has no plan/platform wording: ${j?.error?.message}`);
  }
} finally {
  await setAll(true);
}
console.log("modules on again; waiting for the caches...");
const back = await waitFor(async () => (await text("/try-at-home")).status === 200 && (await text("/hallmark-guide")).status === 200 && (await text("/cast/receiver")).status === 200 && (await text("/p/stud-earrings")).body.includes("tryon-box"), "everything back");
ok(back, "modules are back after switching on");
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail || errors.length ? 1 : 0);
