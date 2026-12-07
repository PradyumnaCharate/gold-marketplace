// UI quality guard (scratch stack only): form-field visibility audit on every page and dialog that has a form, at 390 px and 1280 px,
// plus screenshots of the main pages. Fails when ANY visible input/textarea/select has no visible border (contrast >= 3:1 against the
// surface behind it), unreadable text, no focus indicator, or an error state that looks like the normal state.
//   SHOP_KEY=... OTP_LOG=backend.log API=http://localhost:4130 BASE=http://localhost:3105 node scripts/e2e-ui.mjs ./shots-ui
// Why computed styles: the original defect (try-at-home inputs without a `type` attribute matched no CSS rule and were invisible) cannot be
// caught by a DOM or accessibility check; only the used border/background colours show it.
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE || "http://localhost:3105";
const API = process.env.API || "http://localhost:4130";
const KEY = process.env.SHOP_KEY;
const OTP_LOG = process.env.OTP_LOG;
const SHOTS = process.argv[2] || "./shots-ui";
const PW = "Sturdy-Pass-9871";
if (!KEY || !OTP_LOG) throw new Error("SHOP_KEY and OTP_LOG are required");
if (!/localhost|127\.0\.0\.1/.test(API) || /:4000\b/.test(API)) throw new Error("refusing: API must be the scratch backend, not the live one");
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = Date.now().toString(36);
const errors = [];
const VIEWPORTS = [{ name: "m390", width: 390, height: 844 }, { name: "d1280", width: 1280, height: 900 }];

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

/** Runs inside the page: one record per visible text-like field. */
export function auditInPage() {
  // computed colours can come back as rgb(), color(srgb ...), oklab(...) ...: let a canvas convert whatever the browser reports
  const cv = document.createElement("canvas"); cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const parse = (s) => { if (!s) return null; cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = s; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }; };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // the surface painted behind an element: walk up compositing translucent backgrounds, white page as the last resort
  const surface = (el) => {
    const stack = [];
    for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a === 1) break; } }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = stack.length - 1; i >= 0; i--) base = over(stack[i], base);
    return base;
  };
  const visible = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0"; };
  const out = [];
  const els = [...document.querySelectorAll("input, textarea, select")].filter((e) => !["hidden", "checkbox", "radio", "range", "file", "submit", "button", "image", "reset", "color"].includes(e.type) && visible(e));
  for (const el of els) {
    const cs = getComputedStyle(el);
    const parentBg = surface(el.parentElement || el);
    const own = parse(cs.backgroundColor);
    const ownBg = own && own.a > 0 ? over(own, parentBg) : parentBg;
    const sides = ["Top", "Right", "Bottom", "Left"].map((s) => ({ w: parseFloat(cs[`border${s}Width`]) || 0, st: cs[`border${s}Style`], c: parse(cs[`border${s}Color`]) }));
    const vis = sides.filter((s) => s.w >= 1 && s.st !== "none" && s.st !== "hidden" && s.c && s.c.a > 0);
    const borderC = vis.length ? Math.max(...vis.map((s) => ratio(over(s.c, parentBg), parentBg))) : 0;
    const text = parse(cs.color);
    const r = el.getBoundingClientRect();
    out.push({
      id: el.id || el.name || el.type, tag: el.tagName.toLowerCase(), type: el.type, label: (el.labels?.[0]?.textContent || el.getAttribute("aria-label") || el.placeholder || "").trim().slice(0, 40),
      borderSides: vis.length, borderContrast: +borderC.toFixed(2), bgContrast: +ratio(ownBg, parentBg).toFixed(2), textContrast: text ? +ratio(over(text, ownBg), ownBg).toFixed(2) : 0,
      height: Math.round(r.height), width: Math.round(r.width), radius: cs.borderTopLeftRadius, readOnly: !!el.readOnly,
    });
  }
  return out;
}

const FIELD_SEL = "input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=submit]):not([type=button]), textarea, select";
async function focusState(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    el.blur();
    const a = getComputedStyle(el);
    const before = { s: a.boxShadow, b: a.borderTopColor };
    el.focus({ focusVisible: true });
    if (document.activeElement !== el) return { skipped: true }; // behind a modal drawer: cannot take focus, nothing to judge
    const b = getComputedStyle(el);
    const outline = b.outlineStyle !== "none" && parseFloat(b.outlineWidth) >= 2;
    const r = { changed: outline || before.s !== b.boxShadow || before.b !== b.borderTopColor };
    el.blur();
    return r;
  }, selector);
}

const browser = await chromium.launch();
const mk = async (vp, storageState) => {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, storageState, hasTouch: vp.width < 600 });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${page.url()} ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message}`));
  return { ctx, page };
};

// ---- a customer (registered through the real form) so account pages and the saved-address select can be audited
const email = `ui-${run}@example.test`;
let storage;
{
  const { ctx, page } = await mk(VIEWPORTS[1]);
  await page.goto(BASE + "/register", { waitUntil: "load" });
  await page.getByLabel("Full name").fill("Asha Kulkarni");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PW);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/verify-email/);
  const code = await waitOtp(email);
  await page.getByLabel("Verification code").fill(code);
  await page.getByRole("button", { name: /Verify and continue/ }).click();
  await page.waitForURL(/\/account/);
  await page.goto(BASE + "/account/addresses", { waitUntil: "load" });
  await page.getByRole("button", { name: "Add an address" }).click();
  await page.getByLabel("Address", { exact: true }).fill("12 MG Road");
  await page.getByLabel("City").fill("Pune");
  await page.getByLabel("PIN code").fill("411001");
  await page.getByRole("button", { name: /save/i }).first().click();
  await page.waitForTimeout(800);
  storage = await ctx.storageState();
  await ctx.close();
}

const prod = (await (await fetch(`${API}/api/storefront/products?pageSize=1`, { headers: { "X-Shop-Key": KEY } })).json()).data[0];
const catSlug = (await (await fetch(`${API}/api/storefront/categories`, { headers: { "X-Shop-Key": KEY } })).json()).data[0].slug;

async function addToCart(page) {
  await page.goto(BASE + `/p/${prod.slug}`, { waitUntil: "load" });
  await page.getByRole("button", { name: "Add to cart" }).first().click();
  await page.locator(".cnt").filter({ hasText: "1" }).first().waitFor({ timeout: 60000 });
}
async function shortlist(page) {
  await page.goto(BASE + `/p/${prod.slug}`, { waitUntil: "load" });
  await page.getByRole("button", { name: /Add to try-at-home shortlist/ }).click();
  await page.getByText(/Added to your try-at-home shortlist/).waitFor();
}

/** target = { name, path, as, before(page) runs before the visit, after(page) runs after it } */
const TARGETS = [
  { name: "home", path: "/" },
  { name: "shop", path: "/shop?minPrice=1" },
  { name: "category", path: `/c/${catSlug}` },
  { name: "product", path: `/p/${prod.slug}` },
  { name: "cart", path: "/cart", before: addToCart },
  { name: "checkout-guest", path: "/checkout", before: addToCart, settle: 1200 },
  { name: "checkout-customer", path: "/checkout", as: "customer", before: addToCart, settle: 1500 },
  { name: "login", path: "/login" },
  { name: "register", path: "/register" },
  { name: "verify", path: "/verify-email?email=a%40b.co" },
  { name: "forgot", path: "/forgot-password" },
  { name: "reset", path: "/reset-password?email=a%40b.co" },
  { name: "account-profile", path: "/account", as: "customer" },
  { name: "account-addresses", path: "/account/addresses", as: "customer", after: async (p) => { await p.getByRole("button", { name: "Add an address" }).click(); await p.waitForTimeout(300); } },
  { name: "account-orders", path: "/account/orders", as: "customer" },
  { name: "try-at-home", path: "/try-at-home", before: shortlist, settle: 1200 },
  { name: "content-page", path: "/care" },
  { name: "search-panel", path: "/", after: async (p) => { await p.getByRole("button", { name: "Search" }).first().click(); } },
  { name: "shop-filters", path: "/shop", after: async (p) => { const b = p.getByRole("button", { name: /filter/i }).first(); if (await b.isVisible().catch(() => false)) await b.click(); } },
  { name: "tryon-dialog", path: `/p/${prod.slug}`, after: async (p) => { await p.getByRole("button", { name: "Try it on" }).click(); await p.locator("dialog.tryon[open]").waitFor(); await p.waitForTimeout(400); } },
  ...(globalThis.__EXTRA_TARGETS || []),
];

export async function auditTarget(page, vp, t) {
  const label = `${t.name}@${vp.name}`;
  const fields = await page.evaluate(auditInPage);
  for (const f of fields) {
    const who = `${label} ${f.tag}#${f.id} (${f.label || f.type})`;
    ok(f.borderSides >= 1 && f.borderContrast >= 3, `${who}: border contrast ${f.borderContrast} (sides ${f.borderSides}), background contrast ${f.bgContrast}; must be >= 3`);
    ok(f.textContrast >= 4.5, `${who}: text contrast ${f.textContrast} < 4.5`);
    ok(f.height >= 40, `${who}: height ${f.height}px < 40`);
    ok(f.width >= 60, `${who}: width ${f.width}px < 60`);
  }
  if (fields.length) {
    const sels = await page.evaluate((fsel) => [...document.querySelectorAll(fsel)].filter((e) => e.getBoundingClientRect().width > 0 && e.id).map((e) => "#" + CSS.escape(e.id)), FIELD_SEL);
    for (const sel of new Set([sels[0], sels[sels.length - 1]].filter(Boolean))) {
      const st = await focusState(page, sel);
      ok(st && (st.skipped || st.changed), `${label} ${sel}: no visible focus indicator`);
    }
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(overflow <= 1, `${label}: horizontal overflow ${overflow}px`);
  return fields.length;
}

/** full-page screenshot without the sticky-header and dev-overlay artefacts (a sticky bar would be pasted mid-page) */
async function snap(page, path) {
  await page.addStyleTag({ content: ".site-header{position:static!important} nextjs-portal{display:none!important} .sbar{position:static!important}" });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path, fullPage: true });
}

const report = [];
for (const vp of VIEWPORTS) {
  for (const t of TARGETS) {
    const { ctx, page } = await mk(vp, t.as === "customer" ? storage : undefined);
    try {
      if (t.before) await t.before(page);
      await page.goto(BASE + t.path, { waitUntil: "load" });
      await page.waitForTimeout(t.settle || 500);
      if (t.after) await t.after(page);
      await page.waitForTimeout(300);
      const n = await auditTarget(page, vp, t);
      report.push(`${t.name}@${vp.name}: ${n} fields`);
      await snap(page, `${SHOTS}/${t.name}-${vp.name}.png`);
    } catch (e) {
      ok(false, `${t.name}@${vp.name} crashed: ${String(e.message).split("\n")[0]}`);
    }
    await ctx.close();
  }
}

// ---- error state: submit empty forms, the invalid fields must look different from valid ones
async function errorState(path, button, label) {
  const { ctx, page } = await mk(VIEWPORTS[1]);
  await page.goto(BASE + path, { waitUntil: "load" });
  await page.getByRole("button", { name: button }).click();
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => {
    const el = document.querySelector("[aria-invalid=true]");
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { border: cs.borderTopColor, width: parseFloat(cs.borderTopWidth), shadow: cs.boxShadow };
  });
  ok(!!r, `${label}: an empty submit marks a field aria-invalid`);
  if (r) ok(/rgb\((1[5-9]\d|2\d\d), ?\d{1,2}, ?\d{1,2}\)/.test(r.border) && r.width >= 1, `${label}: invalid field border is red (${r.border})`);
  await page.screenshot({ path: `${SHOTS}/error-${label}.png` });
  await ctx.close();
}
await errorState("/login", "Log in", "login");
await errorState("/register", "Create account", "register");

await browser.close();
console.log(report.join("\n"));
console.log("console errors:", errors.length);
for (const e of errors.slice(0, 15)) console.log("  ", e);
ok(errors.filter((e) => !/Failed to load resource/.test(e)).length === 0, "no console errors");
console.log(`e2e-ui: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
