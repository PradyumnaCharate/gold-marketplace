// Sign-in / sign-up modal journeys + Google button (scratch stack only).
//   PHASE=nokey (shop has googleLogin on, NO client id) | PHASE=key (googleLogin on, client id = GOOGLE_CLIENT_ID, mocked Google script)
//   SHOP_KEY=... OTP_LOG=backend.log API=http://localhost:4130 BASE=http://localhost:3105 PHASE=nokey node scripts/e2e-auth-modal.mjs ./shots-auth
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE || "http://localhost:3105";
const API = process.env.API || "http://localhost:4130";
const KEY = process.env.SHOP_KEY;
const OTP_LOG = process.env.OTP_LOG;
const PHASE = process.env.PHASE || "nokey";
const SHOTS = process.argv[2] || "./shots-auth";
const PW = "Sturdy-Pass-9871";
if (!KEY || !OTP_LOG) throw new Error("SHOP_KEY and OTP_LOG are required");
if (!/localhost|127\.0\.0\.1/.test(API) || /:4000\b/.test(API)) throw new Error("refusing: API must be the scratch backend");
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = Date.now().toString(36);
const errors = [];
const sf = async (path, body) => { const r = await fetch(`${API}/api/storefront${path}`, { method: "POST", headers: { "X-Shop-Key": KEY, "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => null) }; };
function otpFor(email) {
  const txt = fs.readFileSync(OTP_LOG, "utf8");
  const re = new RegExp(`\\[email\\] to=${email.replace(/[.+]/g, "\\$&")} subject="[^"]*your code is (\\d{6})"`, "g");
  let m, last = null; while ((m = re.exec(txt))) last = m[1]; return last;
}
async function waitOtp(email, after = null) { for (let i = 0; i < 40; i++) { const c = otpFor(email); if (c && c !== after) return c; await sleep(250); } throw new Error("no OTP for " + email); }
async function newUser(tag) {
  const email = `am-${tag}-${run}@example.test`;
  const r = await sf("/auth/register", { email, name: "Modal Tester", password: PW });
  if (r.status >= 300) throw new Error("register " + JSON.stringify(r.json));
  const v = await sf("/auth/verify-email", { email, otp: await waitOtp(email) });
  if (v.status >= 300) throw new Error("verify " + JSON.stringify(v.json));
  return email;
}
const MOCK_GOOGLE = `window.google={accounts:{id:{initialize:function(o){window.__gcb=o.callback;window.__gcid=o.client_id;},renderButton:function(el,o){var b=document.createElement('button');b.id='mock-g';b.type='button';b.textContent='Google (mock)';b.style.cssText='width:'+o.width+'px;height:44px';b.onclick=function(){window.__gcb({credential:window.__gtoken||'mock-id-token-0123456789'})};el.appendChild(b);}}}};`;

const browser = await chromium.launch();
const mk = async (vp = { width: 1280, height: 900 }, opts = {}) => {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: vp.width < 600, ...opts });
  if (PHASE === "key") await ctx.route("https://accounts.google.com/gsi/client", (r) => r.fulfill({ contentType: "text/javascript", body: MOCK_GOOGLE }));
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`${page.url()} ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message}`));
  return { ctx, page };
};
const dlg = (page) => page.locator("dialog.authm[open]");
const FORBIDDEN = /platform|plan\b|support|entitle|upgrade|subscription/i;

// ---------------------------------------------------------------- Google button visibility + behaviour
console.log("== google, phase", PHASE);
{
  const { ctx, page } = await mk();
  for (const path of ["/login", "/register"]) {
    await page.goto(BASE + path, { waitUntil: "load" });
    if (PHASE === "key") { await page.locator("#mock-g").waitFor(); ok((await page.evaluate(() => window.__gcid)) === process.env.GOOGLE_CLIENT_ID, `${path}: Google initialised with the shop's client id`); }
    else { const b = page.getByRole("button", { name: /Continue with Google/ }); ok(await b.isVisible(), `${path}: Google button visible without a client id`); }
  }
  await page.screenshot({ path: `${SHOTS}/google-register-page-${PHASE}.png` });
  if (PHASE === "nokey") {
    await page.goto(BASE + "/login", { waitUntil: "load" });
    await page.getByRole("button", { name: /Continue with Google/ }).click();
    const t = await page.locator(".gwrap [role=status]").innerText();
    ok(/Google sign-in is not available right now\. Please use your email\./.test(t), "friendly message on click: " + t);
    ok(!FORBIDDEN.test(t), "message avoids internal words");
    ok(new URL(page.url()).pathname === "/login", "no navigation on click");
    await page.screenshot({ path: `${SHOTS}/google-message-login.png` });
  }
  await ctx.close();
}

// ---------------------------------------------------------------- entry point -> modal, a11y
console.log("== header icon opens the modal");
{
  const { ctx, page } = await mk();
  await page.goto(BASE + "/shop", { waitUntil: "load" });
  await page.waitForTimeout(800);
  const icon = page.getByRole("link", { name: "Log in" });
  ok((await icon.getAttribute("href")) === "/account" ? false : /^\/login/.test(await icon.getAttribute("href")), "icon still links to /login (no-JS fallback)");
  await icon.focus();
  await icon.click();
  await dlg(page).waitFor();
  ok(new URL(page.url()).pathname === "/shop", "no navigation: still on /shop");
  ok((await dlg(page).getAttribute("aria-labelledby")) === "auth-h" && (await page.locator("#auth-h").innerText()) === "Log in", "labelled dialog with heading");
  ok((await page.evaluate(() => document.activeElement?.closest("dialog.authm") !== null && document.activeElement.tagName === "INPUT")), "focus starts in the first field");
  ok(await page.getByRole("tab", { name: "Create account" }).isVisible(), "sign-in / sign-up tabs");
  if (PHASE === "nokey" || PHASE === "key") ok(await dlg(page).getByText("Continue with Google").or(dlg(page).locator("#mock-g")).first().isVisible(), "Google visible in the modal");
  // focus trap
  let inside = true;
  for (let i = 0; i < 18; i++) { await page.keyboard.press("Tab"); if (!(await page.evaluate(() => !!document.activeElement?.closest("dialog.authm")))) inside = false; }
  ok(inside, "Tab never leaves the dialog (18 presses)");
  inside = true;
  for (let i = 0; i < 6; i++) { await page.keyboard.press("Shift+Tab"); if (!(await page.evaluate(() => !!document.activeElement?.closest("dialog.authm")))) inside = false; }
  ok(inside, "Shift+Tab stays inside");
  await page.screenshot({ path: `${SHOTS}/modal-login-d1280-${PHASE}.png` });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  ok((await dlg(page).count()) === 0, "Esc closes");
  ok(await page.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Log in"), "focus returns to the header icon");
  ok(!(await page.evaluate(() => document.documentElement.classList.contains("modal-open"))), "page scroll unlocked");
  // backdrop click
  await icon.click(); await dlg(page).waitFor();
  await page.mouse.click(5, 5);
  await page.waitForTimeout(200);
  ok((await dlg(page).count()) === 0, "backdrop click closes");
  // empty submit -> inline errors, still in the modal
  await icon.click(); await dlg(page).waitFor();
  await dlg(page).getByRole("button", { name: "Log in", exact: true }).last().click();
  await page.waitForTimeout(300);
  ok((await dlg(page).locator("[aria-invalid=true]").count()) === 2, "inline validation errors in the modal");
  // wrong password: message, modal stays
  await dlg(page).getByLabel("Email").fill("nobody@example.test");
  await dlg(page).getByLabel("Password").fill("wrong-password-123");
  await dlg(page).locator("form").getByRole("button", { name: "Log in" }).click();
  await dlg(page).locator("form [role=alert] .err").waitFor();
  ok(true, "wrong password shows an inline error");
  await page.screenshot({ path: `${SHOTS}/modal-login-error-d1280.png` });
  await ctx.close();
}

// ---------------------------------------------------------------- phone: bottom sheet
console.log("== phone bottom sheet");
{
  const { ctx, page } = await mk({ width: 390, height: 844 });
  await page.goto(BASE + "/shop", { waitUntil: "load" });
  await page.waitForTimeout(800);
  await page.getByRole("link", { name: "Log in" }).click();
  await dlg(page).waitFor();
  await page.waitForTimeout(400);
  const r = await dlg(page).evaluate((d) => { const b = d.getBoundingClientRect(); return { l: b.left, w: b.width, bottom: b.bottom, h: b.height, vh: innerHeight }; });
  ok(r.w >= 389 && r.l === 0 && Math.abs(r.bottom - r.vh) <= 1, `sheet is full width and sits at the bottom ${JSON.stringify(r)}`);
  ok(r.h <= r.vh * 0.95, "sheet leaves room above");
  await page.screenshot({ path: `${SHOTS}/modal-login-m390-${PHASE}.png` });
  await dlg(page).getByRole("tab", { name: "Create account" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/modal-register-m390-${PHASE}.png` });
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(ov <= 1, "no horizontal overflow with the sheet open");
  await ctx.close();
}

if (PHASE === "nokey") {
  // ---------------------------------------------------------------- sign up in the modal, verify, land on /account
  console.log("== sign up in the modal");
  {
    const { ctx, page } = await mk();
    const email = `am-reg-${run}@example.test`;
    await page.goto(BASE + "/shop", { waitUntil: "load" });
    await page.waitForTimeout(800);
    await page.getByRole("link", { name: "Log in" }).click();
    await dlg(page).waitFor();
    await dlg(page).getByRole("tab", { name: "Create account" }).click();
    await dlg(page).getByLabel("Full name").fill("Modal Person");
    await dlg(page).getByLabel("Email").fill(email);
    await dlg(page).getByLabel("Password").fill(PW);
    await dlg(page).locator("form").getByRole("button", { name: "Create account" }).click();
    await dlg(page).getByRole("heading", { name: "Verify your email" }).waitFor();
    ok(new URL(page.url()).pathname === "/shop", "verify step happens in the modal, no navigation");
    await page.screenshot({ path: `${SHOTS}/modal-verify-d1280.png` });
    await dlg(page).getByLabel("Verification code").fill("000000");
    await dlg(page).locator("form").getByRole("button", { name: /Verify/ }).click();
    await dlg(page).locator("form [role=alert] .err").waitFor();
    ok(true, "wrong code: inline error");
    await dlg(page).getByLabel("Verification code").fill(await waitOtp(email));
    await dlg(page).locator("form").getByRole("button", { name: /Verify/ }).click();
    await page.waitForURL(/\/account$/, { timeout: 15000 });
    ok((await dlg(page).count()) === 0, "modal closed after sign-up");
    await page.getByText(`Signed in as`).waitFor();
    ok(true, "arrived on /account signed in (next=/account from the header icon)");
    const cookies = await ctx.cookies();
    ok(cookies.filter((c) => /^gf_(at|rt)$/.test(c.name)).every((c) => c.httpOnly), "session cookies are httpOnly");
    ok(!(await page.evaluate(() => document.cookie)).match(/gf_at|gf_rt/), "no token readable by scripts");
    await ctx.close();
  }

  // ---------------------------------------------------------------- wishlist heart completes after sign-in, stays on page
  console.log("== wishlist heart for a guest");
  {
    const email = await newUser("wish");
    const { ctx, page } = await mk();
    await page.goto(BASE + "/shop", { waitUntil: "load" });
    await page.waitForTimeout(800);
    const heart = page.locator("button.heart").first();
    await heart.click();
    await dlg(page).waitFor();
    ok(new URL(page.url()).pathname === "/shop", "heart opens the modal on the same page");
    await dlg(page).getByLabel("Email").fill(email);
    await dlg(page).getByLabel("Password").fill(PW);
    await dlg(page).locator("form").getByRole("button", { name: "Log in" }).click();
    await page.waitForFunction(() => document.querySelectorAll("dialog.authm[open]").length === 0, null, { timeout: 15000 });
    await page.waitForFunction(() => document.querySelector("button.heart")?.getAttribute("aria-pressed") === "true", null, { timeout: 10000 });
    ok(true, "the heart was applied after signing in");
    ok(new URL(page.url()).pathname === "/shop", "still on /shop");
    ok(await page.evaluate(() => document.activeElement?.classList.contains("heart") || document.activeElement === document.body), "focus back on the page");
    await ctx.close();
  }

  // ---------------------------------------------------------------- forgot / reset inside the modal, then log in
  console.log("== forgot and reset in the modal");
  {
    const email = await newUser("reset");
    const { ctx, page } = await mk();
    await page.goto(BASE + "/shop", { waitUntil: "load" });
    await page.waitForTimeout(800);
    await page.getByRole("link", { name: "Log in" }).click();
    await dlg(page).waitFor();
    await dlg(page).getByRole("button", { name: "Forgot your password?" }).click();
    await dlg(page).getByRole("heading", { name: "Forgot your password?" }).waitFor();
    await dlg(page).getByLabel("Email").fill(email);
    await dlg(page).getByRole("button", { name: "Send code" }).click();
    await dlg(page).getByRole("heading", { name: "Choose a new password" }).waitFor();
    await dlg(page).getByLabel("Code from the email").fill(await waitOtp(email));
    await dlg(page).getByLabel("New password").fill("Brand-New-Pass-5521");
    await dlg(page).getByRole("button", { name: "Set new password" }).click();
    await dlg(page).getByText("Password updated. Log in with your new password.").waitFor();
    ok(new URL(page.url()).pathname === "/shop", "reset happened with no page change");
    await dlg(page).getByLabel("Email").fill(email);
    await dlg(page).getByLabel("Password").fill("Brand-New-Pass-5521");
    await dlg(page).locator("form").getByRole("button", { name: "Log in" }).click();
    await page.waitForFunction(() => document.querySelectorAll("dialog.authm[open]").length === 0, null, { timeout: 15000 });
    await page.waitForURL(/\/account$/);
    ok(true, "logged in with the new password");
    await ctx.close();
  }

  // ---------------------------------------------------------------- checkout: log in from the form, cart is kept and claimed
  console.log("== checkout login");
  {
    const email = await newUser("co");
    const { ctx, page } = await mk();
    const prod = (await (await fetch(`${API}/api/storefront/products?pageSize=1`, { headers: { "X-Shop-Key": KEY } })).json()).data[0];
    await page.goto(BASE + `/p/${prod.slug}`, { waitUntil: "load" });
    await page.getByRole("button", { name: "Add to cart" }).first().click();
    await page.locator(".cnt").filter({ hasText: "1" }).first().waitFor({ timeout: 30000 });
    await page.goto(BASE + "/checkout", { waitUntil: "load" });
    await page.locator("form[aria-label=Checkout] a:has-text(\"Log in\")").click();
    await dlg(page).waitFor();
    ok(new URL(page.url()).pathname === "/checkout", "checkout login link opens the modal");
    await dlg(page).getByLabel("Email").fill(email);
    await dlg(page).getByLabel("Password").fill(PW);
    await dlg(page).locator("form").getByRole("button", { name: "Log in" }).click();
    await page.getByText(`Ordering as`).waitFor({ timeout: 15000 }).catch(async (e) => { await page.screenshot({ path: `${SHOTS}/debug-checkout.png`, fullPage: true }); throw e; });
    ok(new URL(page.url()).pathname === "/checkout", "checkout continues on the same page, signed in");
    ok((await page.locator(".cnt").first().innerText()) === "1", "cart kept (claimed) after sign-in");
    await ctx.close();
  }

  // ---------------------------------------------------------------- no JavaScript: links and pages still work
  console.log("== without JavaScript");
  {
    const { ctx, page } = await mk(undefined, { javaScriptEnabled: false });
    await page.goto(BASE + "/shop", { waitUntil: "load" });
    const href = await page.locator('a[aria-label="Log in"]').first().getAttribute("href").catch(() => null);
    ok(/^\/login/.test(href || ""), "no-JS: the account icon is a plain link to /login (" + href + ")");
    await page.goto(BASE + "/login", { waitUntil: "load" });
    ok((await page.locator("form[aria-label='Log in'] input").count()) === 2, "no-JS: /login renders its form");
    ok(/noindex/.test((await page.locator('meta[name=robots]').first().getAttribute("content")) || ""), "/login is noindex");
    ok((await page.getByRole("button", { name: /Continue with Google/ }).count()) === 1, "no-JS: Google button is in the server-rendered page");
    await ctx.close();
  }
}

if (PHASE === "key") {
  console.log("== Google with a client id (mocked Google script and token)");
  // 1. the backend rejects a token it cannot verify (the real library, no network to Google): inline message, modal stays
  {
    const { ctx, page } = await mk();
    await page.goto(BASE + "/shop", { waitUntil: "load" });
    await page.waitForTimeout(800);
    await page.getByRole("link", { name: "Log in" }).click();
    await dlg(page).waitFor();
    await dlg(page).locator("#mock-g").click();
    await dlg(page).locator(".alt-login [role=alert] .err").waitFor({ timeout: 15000 });
    const t = await dlg(page).locator(".alt-login [role=alert] .err").innerText();
    ok(t.length > 5 && !FORBIDDEN.test(t), "bad token: friendly inline message: " + t);
    ok((await dlg(page).count()) === 1, "modal stays open after a refused Google token");
    await ctx.close();
  }
  // 2. success path: the route handler's answer is mocked (a real Google token cannot be made here); the modal must close and sign the shopper in
  {
    const { ctx, page } = await mk();
    await page.route("**/api/auth/google", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: { customer: { id: "c1", email: "g@example.test", name: "G Person" }, cartClaimed: false } }) }));
    await page.goto(BASE + "/shop", { waitUntil: "load" });
    await page.waitForTimeout(800);
    await page.locator("button.heart").first().click();
    await dlg(page).waitFor();
    await dlg(page).locator("#mock-g").click();
    await page.waitForFunction(() => document.querySelectorAll("dialog.authm[open]").length === 0, null, { timeout: 15000 });
    ok(true, "modal closes after a Google sign-in");
    await page.waitForFunction(() => !!document.querySelector('a[aria-label="My account"]'));
    ok(true, "header switches to the signed-in state");
    await ctx.close();
  }
  // 3. register view has the button too
  {
    const { ctx, page } = await mk();
    await page.goto(BASE + "/shop", { waitUntil: "load" });
    await page.waitForTimeout(800);
    await page.getByRole("link", { name: "Log in" }).click();
    await dlg(page).getByRole("tab", { name: "Create account" }).click();
    await dlg(page).locator("#mock-g").waitFor();
    ok(true, "Google button on the sign-up tab");
    await page.screenshot({ path: `${SHOTS}/modal-register-google-key.png` });
    await ctx.close();
  }
}

await browser.close();
console.log("console errors:", errors.length);
for (const e of errors.slice(0, 15)) console.log("  ", e);
ok(errors.length === 0, "no console errors");
console.log(`e2e-auth-modal (${PHASE}): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
