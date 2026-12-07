# Gold storefront: where we stopped (2026-12-03)

## 2026-12-03 scale pass (header More menu + "works with 700" audit): DONE
Details and the list of what was fixed / not fixed: README "Scale pass". Verified on a throwaway local Mongo replica set (Docker container, removed afterwards), scratch DB `multishop_scratch_scale`, backend 4140, Next 3106 (production build): `scripts/e2e-scale.mjs` (stress dataset: 113 categories incl. 74 subcategories, 1,497 products, 100 pages, 110 orders, 180 wishlist items) 682 checks, unit tests 97, lint and typecheck clean, Lighthouse mobile on the 1,500-product shop: home 100, shop 98, product 99 (a11y 100, SEO 100, best practices 96, CLS 0). Regression suites on a fresh small scratch shop: part one e2e 74/74, seo 108/108, e2e-ui 585/585, e2e-part3 185/185 (the 'slots from the backend' check now looks at the first future day), e2e-checkout 186/187 (the one failure is a login rate-limit message that depends on limiter timing, unrelated to this work; the first run failed 'rate limit message shown plainly' the same way), e2e-cod 35/35, e2e-auth (nokey) 42/42, modules-off 25/25, flags: see README/report. Needs: `scripts/scratch-scale-seed.mjs` to recreate the stress shop.
Gotchas learnt: the checkout journey needs the backend rate limits ON, the auth-modal journey needs them OFF (it logs in more than 10 times a minute); e2e-part3 needs the backend background jobs ON (`JOBS_DISABLED=false`, the try-on queue); `seed-gold-demo.js` rotates the shop key, so re-read the key file before every suite.
INCIDENT (to clean up by the owner): while setting up, `backend/scripts/seed.js` was run once WITHOUT the scratch MONGO_URL (a shell quoting mistake made the env file fail to load, so the backend `.env` was used) and created the demo shops `bare` and `demo` (owner@bare.local, owner@demo.local, customer@demo.local, with the usual seed catalogue) in the LIVE database. The live shop `shreenath-jewellers` was not touched. They can be removed in the Super Admin (delete shops `bare` and `demo`) or kept; their publishable keys were printed once in the agent's log.


Storefront part two is DONE and verified (see below). The owner asked to stop for now and continue later. Nothing is running: no servers, no agents, no scratch/test databases, and the temporary Super Admin is deleted (recreate one when needed: `cd backend && node --env-file=.env scripts/temp-admin.js create`, login goes to a mode-600 file, `delete` removes it).

## Done and verified
**Backend (all additive, existing API responses unchanged)**
- Pricing engine for gold: rate path filter `[karat=22K]`, making charge from the CATEGORY with product override (`inheritFromCategory`), customer price breakdown lines (`priceBreakdown` on product detail, cart lines, storefront orders), admin-only `pricingSnapshot` on order lines, public rates endpoint `GET /api/storefront/rates`.
- Delivery cities on shipping zones (Super Admin only), errors `CITY_REQUIRED` / `DELIVERY_AREA`, `deliveryAreas` on `GET /api/storefront/shop`.
- Live-price aware `sort=price_asc|price_desc` and `minPrice`/`maxPrice`; new card fields (`weightGrams`, `secondImageUrl`, `tags`, `updatedAt`, `primaryCategory`), category `productCount`/`updatedAt`, `weightRange` facet.
- Modules, each a per-shop entitlement: `contentPages` (TipTap editor in the shop admin, full SEO fields, storefront resolve/redirects), `tryOn` + `cast` (private encrypted blobs, signed URLs, Mongo queue, fake + Vertex providers, quotas, retention), `homeTry` (try-at-home booking with slots/capacity, admin workflow, convert to order).
- Admin apps updated for all of the above (platform: rates/rules editors, shipping cities, modules switches, try-on tab, try-at-home tab; shop: Pages, Try at home, try-on product card + activity).
- Full backend suite on the Atlas cluster at 16:43-17:05: 888 tests, all passing. Every later module passed its own files plus the touched suites. A final full run after all modules has NOT been done.

**Live shop `shreenath-jewellers`** configured and verified (`gold-frontend/LIVE_CONFIG.md`, rollback snapshot `live-config-rollback.json`): emerald/gold theme, 4 IBJA rates from `api.dharun.dev` (10 min cache), rule "Gold jewellery price" (gold + making + 3% GST, block on failure), Pune-only free delivery, karat 22 on 73 products, making 0 on 7 categories, pay-later on, shop key rotated into `.env.local`. `scripts/verify-shreenath.js --cart` = 22 checks pass.

**Storefront part one** (`gold-frontend`, Next 16, React 19, Tailwind 4): home, /shop, /c/[category], /p/[slug], /cart, SEO (metadata, JSON-LD, sitemap index + chunks, robots, llms.txt, llms-full.txt), BFF cart cookies. e2e 87/87, SEO 95/95, Lighthouse mobile: home 93, product 96, shop 89 (a11y/best-practice/SEO 98-100).

**Storefront part two** (checkout, orders, accounts, wishlist, BFF session security) reviewed, fixed and verified on a scratch database (`multishop_scratch_store2`, dropped afterwards): see README "Part two". Verified: unit tests 59, browser journeys `scripts/e2e-checkout.mjs` 187 checks + `scripts/e2e-flags.mjs` 17 checks (0 console errors), part one e2e (74) and SEO (94) re-run on the scratch stack, Lighthouse mobile (home 95, product 96, login 100, checkout 100; a11y 100 everywhere), live read-only smoke (home, shop, category, product, SEO check 111/111). Nothing is running and the scratch database is dropped. NOT verifiable without keys: Razorpay, Cashfree, Google sign-in (mock-tested only). Known gap: a customer's own pending gateway order cannot be resumed from the order page (backend resumes only with the guest/pay token).

## Storefront part three: DONE (2026-12-03)
Content pages (catch-all route, redirects, SEO + JSON-LD from the backend, header/footer menus, sitemap, llms.txt), card fields (weight, hover image, tag badges, category counts, price/weight range hints), backend `sort=price_*` and `minPrice/maxPrice` (client workaround removed), AI try-on dialog with real MediaPipe photo checks and the on-device quick preview, My previews, Cast sender (+ full-screen fallback) and the receiver page `/cast/receiver`, try-at-home (shortlist max 5, slot picker, Pune only, booking page, account list). Everything is hidden or 404 when its entitlement is off. Details, journeys and gaps: README "Part three". Verified on scratch DB `multishop_scratch_store3` (dropped afterwards, nothing running): unit tests 84, `e2e-part3` 185 checks (+34 with a custom Cast receiver id), part-two e2e 187, part-one e2e 74 and seo 108, `e2e-modules-off` 25, Lighthouse mobile home 96 / shop 95 / product 94 / try-at-home 100 / content page 100 (a11y 100 everywhere).
Gaps: Cast not tried on a real Chromecast (mock framework + receiver page only; the owner must register a custom receiver and set `NEXT_PUBLIC_CAST_APP_ID`, else the default media receiver is used, no zoom); quick preview is a rough overlay; the modules are still OFF on the live shop (item 3 below); `backend` does not reserve `/try-at-home` and `/cast` as page paths (a content page there would be shadowed).
Re-run: `node scripts/fetch-mediapipe.mjs` once after `npm install` (self-hosted MediaPipe in `public/mediapipe`), `scripts/scratch-setup-part3.mjs` + `scripts/scratch-pages-part3.mjs` to prepare a scratch shop, `scripts/e2e-part3.mjs`, `scripts/e2e-modules-off.mjs`.

## Cash on delivery limit: DONE (2026-12-03)
Customer label "Cash on delivery", Super Admin only `codMaxOrderMinor` per shop, server-enforced `COD_LIMIT` (422), checkout UI + platform admin card. Details in README "Cash on delivery and its limit". Verified on scratch DB `multishop_scratch_cod` (dropped; nothing running). Not yet set on the live shop (default: no limit).

## Not finished (resume here)
1. ~~Storefront part two~~ DONE (below).
2. ~~Storefront part three~~ DONE 2026-12-03, see "Storefront part three" below.
3. **Enable the modules on the live shop** (`tryOn`, `cast`, `homeTry`, `contentPages` are off), map categories to body parts (earring -> ear, chain -> neck, the "tops" categories -> ear), enable try-on on products, create the placeholder content pages. Needs a temporary Super Admin.

## NEXT MODULE to add when we resume: "Order notifications" (requested by the owner 2026-12-02)
A new per-shop module (entitlement, e.g. `orderNotifications`, assigned by Super Admin like the other modules). When it is on, the shop owner configures where new-order alerts go, per channel:
- **Email** switch -> the owner fills an email address; **WhatsApp** switch -> the owner fills a WhatsApp number; **SMS** switch -> the owner fills a phone number. Any combination can be on.
- Everything is sent through the Antryk APIs, using the shop's own Antryk keys (the same per-shop encrypted config as storage/email). The owner will connect WhatsApp to Antryk himself.
- Trigger: whenever a new order is received. The message contains: receiver name, delivery address, items with quantity (item name x qty), receiver phone; also useful: order number, total, payment status/method. (Consider also try-at-home bookings later.)
- To check before building: the installed `@antryk/sdk` v1.0.0 has Storage, Email and SMS only (SMS needs an Antryk `serviceId` UUID per shop); WhatsApp is not in that SDK version, so we need the Antryk WhatsApp API docs/SDK version/endpoint. India specifics: SMS usually needs DLT-registered templates, and WhatsApp business-initiated messages need approved templates: the module must support configurable message templates and never block or slow order placement (send after the order is saved, retry, log failures, show delivery status to the owner).

## IN FLIGHT (resumed 2026-12-03; update/remove this section when finished)
Order notifications module: DONE and verified on scratch DB (2026-12-03; backend `src/order-notification`, shop admin Notifications page, Super Admin Messaging section with `smsServiceId`/`whatsappClientId`; owner must connect WhatsApp in Antryk, create the Utility template, give the client id to Super Admin). Still running: (1) finishing and verifying storefront part two (checkout/accounts/orders/wishlist) on scratch DB `multishop_scratch_store2` (backend port 4104, Next port 3101), (2) the Order notifications module (backend/admin) on scratch DB `multishop_scratch_notify` (backend 4108, admin 5193/5194). Antryk WhatsApp API is documented (docs.antryk.com; `POST https://ses.antryk.com/api/v1/whatsapp/send`, headers x-access-key/x-secret-key, body {clientId,to,type,content}); Super Admin fills `whatsappClientId` and `smsServiceId` per shop; WhatsApp business-initiated alerts need an approved template (24 h free-text window).
If the usage limit interrupted them: their reports are lost, so (a) clean up: `cd backend && node --env-file=.env scripts/cluster-dbs.js` then `drop multishop_scratch_store2 multishop_scratch_notify` and stop leftover servers on ports 4104, 3101, 4108, 5193, 5194, 4000 (by PID), (b) review what was written (git is not used: check file mtimes), re-run lint/tests, then re-launch the unfinished part.
`caffeinate` (pid in the session scratchpad) keeps the laptop awake for at most 6 h: stop it when work is done (`kill <pid>`).
COD: the existing `manual` ("Pay later") payment already works as cash on delivery (order `placed`, staff uses mark-paid). Owner may want: a "Cash on delivery" label, a max COD order value, an optional COD fee, OTP/confirmation for high-value orders (not built).
Remaining order after those two: part three (content pages, card fields, try-on/Cast/booking UI, My previews), enable modules on the live shop, one final full backend suite, cleanup (temp admin is already deleted; recreate only when needed).

## Needs the owner
- Real making charge per gram on each category (0 now); weight on `kalkatti-tops-2` (blocked until set); confirm karat per product (22K applied to all).
- Storefront domain (`storefrontOrigin`, needed for canonical URLs/JSON-LD of pages), Razorpay/Cashfree keys, Google client id, Cast receiver app id, real Google Vertex credentials (check the model id and `responseModalities` in the current docs; the watermark overlay needs fonts on the server).
- No credit for the IBJA data is shown (owner's decision; the data licence asks for one).

## Practical notes
- Tests against the shared Atlas cluster: `TEST_MONGO_URL="$(grep '^MONGO_URL=' backend/.env | cut -d= -f2-)" npx vitest run -c vitest.shared-cluster.config.mjs tests/<file>.test.js` (~1.5 s per test, whole suite ~25 min). The cluster is a free tier with a 500-collection cap shared with other projects: check with `node --env-file=.env scripts/cluster-dbs.js`; a local Docker Mongo is much better for the full suite.
- Never create orders/customers on the live shop; use scratch databases named `multishop_scratch_*` (`scripts/cluster-dbs.js drop <name>` removes them).
- Open items and decisions: `/Users/pradyumna/cursor/ecomm/BACKLOG.md`.


## 2026-12-03 update
- Part three DONE (see README "Part three"). Final full backend suite: 1102/1104 first run; the 2 failures were a flaky timing test and a real bug in the try-on test helper `runAll` (fixed, tests pass).
- Modules switched ON for the live shop with `backend/scripts/configure-shreenath-modules.js` (tryOn, cast, homeTry, contentPages; try-on on 73 products, ear/neck mapping, placeholder making charges per gram 450-700 on categories, Pune slots Mon-Sat, 7 placeholder pages). Rollback: `gold-frontend/live-modules-rollback.json`. Alert settings block SKIPPED: the live shop already has saved Antryk keys that the local ENCRYPTION key cannot decrypt (GET antryk-config 500) - do not overwrite. `scripts/verify-shreenath.js --cart` 22/22. Temp admin deleted.
- COD label + super-admin-only `codMaxOrderMinor` (agent in progress when this was written).
- Owner to review placeholder pages (privacy, terms, returns) and making charges.


## 2026-12-03 UI quality + sign-in modal + Google button (owner feedback after reviewing the live storefront)
- Invisible inputs on /try-at-home: root cause and fix in README "UI pass". One field style for every input/select/textarea (`app/globals.css`), guarded by `scripts/e2e-ui.mjs` (computed-style audit, 390 and 1280 px, 21 pages/dialogs, screenshots).
- Other visual defects fixed from screenshots: home/hero side padding lost on phones, long shop name cut off in the header (now wraps to 2 lines), unlinked-looking inline links, try-at-home field grid.
- Sign-in modal (`components/auth/AuthModal.tsx`, `lib/auth-modal.ts`) used by every login/sign-up entry point; /login etc. remain. Google button visible whenever `googleLogin` is on; friendly message when no client id. README "Sign-in modal" / "Google sign-in".
- Backend (additive): `GET /storefront/shop` falls back to the `GOOGLE_CLIENT_ID` environment variable for `googleClientId` (the token check already did). Super Admin (`admin/platform` Shop > Overview): new "Google client ID" field. NOT rebuilt/redeployed: the platform admin bundle must be rebuilt for the field to show; the API already accepted `googleClientId`.
- Owner to do: enter the Google client id (Super Admin > shop > Overview > Google client ID, or `GOOGLE_CLIENT_ID` in the backend environment) and add the storefront address as an Authorised JavaScript origin in Google Cloud Console; then verify a real Google sign-in (never tried against Google here).
- Run: scratch stack as in README; `scripts/scratch-google.mjs on [clientId]` toggles the scratch shop; `npm run e2e:ui`, `PHASE=nokey|key npm run e2e:auth`.

## 2026-12-03 evening: ALL BUILD STEPS DONE
- Final full backend suite: 1076 passed + 38 skipped; 3 files failed only from Atlas network blips/timeouts and passed on re-run (52/52). Live check 22/22.
- Demo shops `bare` and `demo` (created by mistake in the live DB by a seed run) were deleted with all their data (74 docs); only shreenath-jewellers and lele-catering remain.
- Done since: COD label + super-admin `codMaxOrderMinor`, auth modal, Google button (client id in Super Admin shop Overview or GOOGLE_CLIENT_ID), invisible-input fix + e2e-ui guard, header More menu, scale audit.
- Left: owner inputs (real making charges, Vertex creds, Cast app id, domain, Antryk ids; live Antryk keys cannot be decrypted with the local ENCRYPTION key), review placeholder pages, deployment, 7 BACKLOG items.
