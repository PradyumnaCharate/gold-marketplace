# Gold storefront (parts one, two, three and the UI/sign-in pass)

Next.js 16 (App Router) storefront for a gold-jewellery shop, themed from the backend and priced from live gold rates.

## Run
```
cp .env.local.example .env.local   # or create it, see below
npm install
npm run dev            # http://localhost:3100
npm run build && npm start   # production, port 3100 (the backend must be reachable during build: pages are prerendered/ISR)
npm test               # vitest unit tests
npm run lint && npm run typecheck
npm run e2e            # Playwright checks against a running app + live API (needs Chromium)
npm run seo            # no-JS SEO checks against a running app
npm run e2e:ui         # form-field visibility guard + screenshots (scratch stack)
npm run e2e:auth       # sign-in modal and Google journeys (scratch stack)
```

## Environment (server only, never NEXT_PUBLIC)
- `API_URL` backend base URL, `SHOP_KEY` publishable shop key (sent as `X-Shop-Key`, never exposed to the browser), `SHOP_SLUG`.
- `NEXT_PUBLIC_SITE_URL` the public address of THIS storefront, e.g. `https://www.example.com` (origin only, no trailing path; default `http://localhost:3100`). It is the single source for every absolute URL the site emits: `metadataBase` and canonical links, Open Graph URLs, all JSON-LD (Organization, WebSite, product, breadcrumbs, content pages), `sitemap.xml` and its chunks, `robots.txt` (`Host`, `Sitemap`), `llms.txt` / `llms-full.txt`, and the allowed origin of the BFF CSRF check. Set it BEFORE `next build` (Next inlines `NEXT_PUBLIC_*` at build time) and keep it the same at `next start`. In production a localhost value logs a warning at start-up. See `.env.example`.
- Also set the same address as the shop's `storefrontOrigin` in the Super Admin (shop profile): the backend builds the JSON-LD and canonical of content pages from it, and this app only fills the gaps while it is empty.

The browser only talks to this app. `app/api/*` route handlers forward to the backend; the cart id and token live in httpOnly `SameSite=Lax` cookies (`gf_cart`, `gf_cart_token`, Secure in production).

## Structure
- `app/` pages (`/`, `/shop`, `/c/[category]`, `/p/[slug]` in the `(site)` group, which alone carries the site JSON-LD; private pages `/cart`, `/checkout`, `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/account/*`, `/wishlist`, `/orders/[id]` are `noindex` with no JSON-LD), `app/api/*` handlers, `sitemap.ts`, `sitemap-index.xml` (served at `/sitemap.xml` through a rewrite), `robots.ts`, `manifest.ts`, `llms.txt`, `llms-full.txt`.
- `lib/` pure helpers (money, theme sanitiser, filters, listing, JSON-LD, sitemap/llms builders, features) and server data access (`api.ts`, `catalog.ts`, `cart-server.ts`), `store.ts` (Zustand).
- `components/` UI. `app/globals.css` is the reference HTML's CSS ported 1:1 (same class names) on top of Tailwind 4.
- `tests/` vitest, `scripts/` e2e and SEO checks.

## Theme and feature switching
- `GET /storefront/shop` theme is validated (`lib/theme.ts`, colours `#RGB/#RRGGBB/#RRGGBBAA`, radius `rem|px`) and set as CSS variables on `<html>` on the server, so there is no flash. Bad values fall back to the reference defaults. Fonts and extra tokens are static.
- `lib/features.ts` turns `entitlements` into switches: wishlist icon, reviews/ratings, accounts. `tryOn`, `cast`, `homeTry`, `contentPages` are undefined today (off): the product page hides the try-on/cast box and the home page shows the "how pricing works" band instead of "try at home in three steps". Set them to `true` in the backend entitlements to reveal the UI integration points (`components/ExtraActions.tsx`, home band).

## Data notes
- Sort, price (`minPrice`/`maxPrice`, rupees in the URL, minor units to the backend), karat (`cf.karat=18,22`), weight, category, search and paging are all done by the backend (`lib/catalog-query.ts`, `getListing`), which prices by the live rate when the shop has a pricing rule. The old client-side price workaround is gone. Filter hints (price and weight range) come from the unfiltered `facets=true` call of the category (`getBounds`).
- Catalogue fetches use `revalidate: 60` with tags; cart calls are never cached.
- Business refusals (stock, delivery area) are returned by our handlers as HTTP 200 with `{error}` so the browser console stays clean.

## SEO assets
Per-page metadata, canonical (paginated pages self-canonical, filtered/search URLs `noindex` with canonical to the clean listing), Open Graph/Twitter, JSON-LD (Organization, WebSite+SearchAction, Product+Offer, BreadcrumbList, CollectionPage+ItemList), sitemap index + chunks of 1,000 (`lastmod` = latest gold-rate update, since prices only change with the rate), `robots.txt`, `llms.txt`, `llms-full.txt`, web manifest, favicon from the shop logo.


# Part two: checkout, orders, accounts, wishlist

## Routes
- `/checkout` guest checkout when `entitlements.guestCheckout` is on (otherwise log in first, the cart travels with the shopper). Contact, address, delivery method (from `POST /shipping/quotes`), payment method (whatever `GET /payment-methods` returns), notes, coupon box (only when `entitlements.discounts`), summary with the per-line breakdown. All money shown comes from the backend cart; the browser never computes it.
- `/orders/[id]` confirmation and tracking (status timeline, items with breakdown, totals, address). Guests are authorised by the guest order token the checkout returns, kept in the httpOnly cookie `gf_orders` (never in a URL); customers by their session. Pending gateway orders poll for the webhook result and offer "Pay now" (guest token orders).
- Accounts (only with `entitlements.customerAccounts`): `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/account` (profile), `/account/addresses`, `/account/orders` (paginated), `/wishlist` (with `entitlements.wishlist`). Hearts on cards and on the product page; guests get the sign-in modal (see "Sign-in modal"). Google sign-in: see "Google sign-in".

## Session security (BFF)
- The browser never sees a token. `gf_at` (access, 14 min) and `gf_rt` (refresh, 14 days) are httpOnly, SameSite=Lax (Secure in production), set only by route handlers. `gf_in=1` is a plain non-secret hint so guests make no session call.
- `lib/session.ts` `runAuthed`: missing/expired access token or a backend 401 triggers one refresh and one retry. Refresh tokens rotate and are single use, so `lib/refresh-gate.ts` shares one refresh between concurrent requests (plus a 15 s grace for requests sent before the browser stored the new cookies). A refresh the backend rejects (invalid, expired, reuse: the backend then revokes the family) clears the cookies. The gate is per Node process; with several instances put the refresh behind a shared lock or sticky routing.
- `lib/bff.ts` `route()` wraps every handler: Origin check on every non-GET (our origin only, or an explicit `Sec-Fetch-Site: same-origin`), zod-strict bodies, no arbitrary header forwarding (only the headers `lib/api.ts` builds), `Cache-Control: no-store`. Business refusals (wrong password, stock, delivery area, rate limit) are HTTP 200 `{ error: { code, message, status, details } }` as in part one; CSRF is 403, a malformed body 400. A backend 5xx is replaced by a generic message (the backend wording and details never reach the browser).
- Hardening from the part-two review: `safeNext` rejects every control character and any backslash (`/\t/evil.com` is `//evil.com` to a browser); the cart id cookie must be a 24-hex ObjectId before it is placed in a backend path; logout empties the refresh grace cache so a revoked session cannot be handed cached tokens; the checkout compares the newest backend cart (not a stale render) with the total the shopper saw.
- Logout revokes the refresh family on the backend and clears session and cart cookies (a claimed cart belongs to the customer). Access tokens are stateless JWTs (15 min) and cannot be revoked earlier.
- After sign-in the guest cart is claimed (`POST /carts/:id/claim`); from then on the cart is reached with the session, not the guest token.

## Checkout idempotency
The browser makes one attempt id (uuid) per placement attempt; it is sent as `Idempotency-Key`. A double click, or a retry after a lost response, reuses the id (in-process dedupe in `lib/checkout-server.ts` plus the backend key). After any definitive answer the next attempt gets a new id. Before ordering, the handler compares the total the shopper saw with the backend cart: a mismatch returns `PRICE_CHANGED` with the fresh cart and nothing is ordered.

## Payment gateways (UNVERIFIED)
`lib/gateways.ts` implements the Razorpay checkout script and Cashfree JS flows behind one `runGateway(provider, clientPayload, ctx, deps)`. They need keys that do not exist here: only unit-tested with mocked SDKs. Google Identity Services (`components/auth/GoogleButton.tsx`) is likewise built but untested against Google; the route handler `/api/auth/google` is unit-tested with a mocked backend. Stripe/PayPal are not implemented in the browser (a clear message is shown).

## Testing
- `npm test` (vitest): helpers, session/refresh gate, CSRF, order token cookie, timeline, error mapping, gateway mocks, route handlers with a mocked backend.
- `npm run e2e:checkout` full journeys (guest, new customer with OTP, login/logout, reset, addresses, wishlist, session refresh/reuse, CSRF, keyboard-only, pagination, mobile widths). It needs a SCRATCH stack, never the live shop: `backend/scripts/seed-gold-demo.js` (refuses unless the database name starts with `multishop_scratch_`) creates the `gold-demo` shop; run the backend on another port with `JOBS_DISABLED=true` and its stdout in a log (the console mailer prints OTPs, the e2e parses them), start the storefront with `API_URL`, `SHOP_KEY`, `SHOP_SLUG`, `NEXT_PUBLIC_SITE_URL` in the environment (do not overwrite `.env.local`), then `SHOP_KEY=... OTP_LOG=backend.log API=http://localhost:4104 BASE=http://localhost:3101 node scripts/e2e-checkout.mjs shots`.
- `next.config.ts` allows the image host of a local `API_URL` (loopback only) for the scratch stack. Seed the demo shop with `PORT=<backend port>` (image URLs are stored absolute), and rebuild the storefront after re-seeding (pages are prerendered with those URLs).
- `npm run e2e:flags` (scratch stack only, run after `e2e:checkout`) flips `guestCheckout` / `customerAccounts` through the platform API and checks login-required checkout, 404 account routes, no hearts/account link, then restores the entitlements. The shop is cached for 60 s, so it takes a few minutes.
- Part one's `scripts/e2e.mjs` and `scripts/seo-check.mjs` also run against the scratch stack with `PRICE_MIN/PRICE_MAX`, `PRODUCT_SLUG`, `SEARCH_TERM`, `CATEGORY_SLUG`, `CATEGORY_NAME`, `NO_LOGO=1` overrides.

## Caching notes (part two)
- The auth pages, `/wishlist`, `/forgot-password` and the `/account` layout are `force-dynamic`: they depend on `entitlements` through `notFound()`, and a statically cached 404 outlived the flag change (found by `e2e:flags`: ISR kept serving a cached 404 for `/login` for many minutes and the regeneration threw DYNAMIC_SERVER_USAGE). Their forms are server-rendered with the query parameters (`next`, `email`), which also removed the layout shift they had (CLS 0.34 -> 0).
- Static pages (`/checkout`, `/cart`, ...) read the entitlements through the root layout; a flag change reaches them within about two minutes (60 s data cache + 60 s page revalidation). The sitemap and its index are cached 5 minutes.

## Known gaps (part two)
- A signed-in customer whose gateway order is still `pending_payment` cannot resume payment from the order page: the backend only resumes with the guest/pay token (`POST /orders/:id/pay`), which customer orders do not get. Manual (pay later) orders are unaffected.
- The refresh gate and the checkout in-process dedupe are per Node process (see above); the backend `Idempotency-Key` is the durable guard.
- Razorpay, Cashfree and Google sign-in are unit-tested with mocks only (no keys here).


# Part three: content pages, card fields, try-on, Cast, try at home

Every module is a per-shop entitlement taken from `GET /storefront/shop` (`lib/features.ts`). Off means: no button, no menu item, no sitemap entry, and the route is a 404. No wording anywhere mentions plans, platform or support.

## Account area structure
`app/account/(core)` (profile, addresses, orders), `app/account/previews` and `app/account/bookings` each have their own layout calling `components/account/AccountFrame.tsx` with the entitlement they need. A route whose module is off therefore answers a real 404 status before anything is streamed (a nested layout under one shared parent layout had already sent a 200 with the not-found screen inside it).

## Content pages (`contentPages`)
- `app/(site)/[...slug]/page.tsx` serves any path the backend knows (`GET /pages/resolve?path=`, cached 60 s). An old path (`redirectFrom`) is a permanent redirect (Next sends 308), `/About` or `/about/` is redirected to the stored path, drafts, unknown paths, paths with more than 5 segments or odd characters are 404 without calling the backend, and a shop without the entitlement is 404.
- SEO from the backend (`lib/page-seo.ts`): title (shop name appended unless already in it), description, keywords, canonical (falls back to our own site url while the shop has no `storefrontOrigin`), robots (`noindex` pages stay reachable), Open Graph and Twitter, and the backend's JSON-LD (FAQPage, Article, breadcrumbs, custom). While `storefrontOrigin` is unset the backend leaves out `url`/breadcrumb `item`: they are filled from our site url.
- Header and footer menus come from `showInHeader` / `showInFooter` (`menuLabel`, `menuOrder`). The sitemap lists pages that are not noindex and not excluded (`lastmod` = page `updatedAt`, the page's own priority and changefreq); `llms.txt` and `llms-full.txt` get a "Pages" section.
- Static routes win over the catch-all, so a page whose path is `/try-at-home` or `/cast/receiver` would never show (the backend does not reserve those two paths).

## Cards and listings
`ProductCard` shows `weightGrams` (under the title with the karat), tags as badges (the tag that equals the category name is dropped, at most two), the `secondImageUrl` as a hover image (only on devices with a fine pointer and hover: `display:none` elsewhere, so phones never download it), and categories show `productCount`. The filter panel hints "Pieces range from ... to ..." and "Available from ... g to ... g" use the `priceRange` / `weightRange` facets.

## AI try-on (`tryOn`)
- Product page: "Try it on" only for pieces the backend flags (`tryOn: { enabled, bodyPart }`; the body part is fixed by the backend, so it is shown, not chosen). `TryOnDialog` (native `<dialog>`, full screen on phones) is downloaded only when asked for.
- Photo: camera capture or upload, resized to 1280 px and re-encoded as JPEG in the browser (drops EXIF), at most 4 MB. Checks before upload with MediaPipe Tasks Vision (face for ear/neck, hand for hand): no face/hand, too small, side-on face, too dark, too bright, each with what to fix. MediaPipe runs from our own origin: `node scripts/fetch-mediapipe.mjs` copies the WASM from `node_modules` and downloads the two models into `public/mediapipe` (needed once after `npm install`; if the files are missing the check is skipped and the server still validates the photo).
- Consent box is required; the "keep my photo 24 h" box is optional. Remaining tries ("3 AI previews left today"). `POST /api/tryon` (multipart BFF) then polling `GET /api/tryon/:id` every 1.5 s, cancel, before/after slider (range input, keyboard works), "AI preview" label, disclaimer, download, delete, "Try another photo". A repeat of the same photo is a backend cache hit, so there is no separate "regenerate" button.
- Failure, busy, daily limit and unavailable piece show a plain message and offer the **quick preview**: the product photo (plain background removed in the browser) is drawn on the shopper's photo at the landmarks (ear lobe, under the chin, ring finger or wrist); nothing is uploaded and the picture says "Quick preview".
- Saving needs login: guests get "Log in to save", the finished job is kept (httpOnly job cookie, 24 h) and reopens after login (`sessionStorage` marker). Saving needs the second consent. `/account/previews` (account area, `noindex`, 404 without the entitlement): grid, product link, part, date, add to cart, download, delete with confirmation, Cast.
- BFF: the guest quota session id (`gf_tryon_s`) and job tokens (`gf_tryon`) are httpOnly cookies and never in a response body; the backend's signed image urls are rewritten to our proxy `/api/tryon/file/:token`, so the browser never talks to the backend host.

## Cast (`cast`)
- `lib/cast.ts` loads Google's sender script only after the tap; the tap opens the browser's device picker (`PAGE_SCOPED`, never auto-join). With `NEXT_PUBLIC_CAST_APP_ID` set (public id of the registered custom receiver) it talks on `urn:x-cast:com.aurum.gallery` (`show` with the whole list so the TV can `next`/`prev` itself, `zoom`, `clear`); without it the Default Media Receiver shows the images (no zoom). The `CastBar` (phone as remote: swipe or buttons, zoom, Stop) stays visible while casting.
- The TV only gets short-lived urls from `POST /api/cast/sign`, rewritten to `<site>/api/cast/media/:token` (our proxy, no cookie or key needed). Where Cast does not exist (iPhone, Safari, Firefox) the button becomes "Full screen" (viewer with next/previous).
- Receiver page `/cast/receiver` (`noindex`, 404 without the entitlement) is what you register as the Custom Receiver URL in the Google Cast console; idle screen with the logo, crossfade, shows only images from `/api/cast/media/` of its own origin.

## Try at home (`homeTry`)
- Shortlist of at most 5 pieces (never more than the shop's `maxItems`), kept in this browser (`localStorage`), button on the product page, count on the header link. `/try-at-home` (indexable, JSON-LD breadcrumb, in sitemap and llms.txt): shortlist, day and window picker (seats left, full windows disabled), address (the city is fixed to the shop's service city, Pune), guest contact or signed-in prefill, notes. One `Idempotency-Key` per attempt, so a double click books once. Refusals (`SLOT_FULL`, `TOO_MANY_ITEMS`, `ITEM_UNAVAILABLE`, `AREA_NOT_SERVED`, `LOGIN_REQUIRED`, rate limit) have their own messages.
- `/try-at-home/booking/:id` (noindex): status, slot, pieces, progress, cancel before the cut-off. A guest's booking token is an httpOnly cookie (`gf_bookings`); customers use the session; `/account/bookings` lists a customer's visits.

## Testing (part three)
- `npm test`: 84 unit tests (part three adds geometry, cutout, card helpers, page SEO, sitemap/llms, shortlist, booking helpers, BFF handlers with a mocked backend).
- `scripts/e2e-part3.mjs` (scratch stack only; env `BASE API SHOP_KEY OTP_LOG PHOTO_FACE PHOTO_HAND`, optional `CAST_APP_ID`, `SECTIONS=cards,pages,tryon,cast,hometry`, `RESET_QUOTA_CMD`): real browser journeys with real MediaPipe, the fake try-on provider and a mock Cast framework. Seed the scratch shop with `backend/scripts/seed-gold-demo.js`, then turn the modules on and add tags, second images and pages with the platform and shop admin APIs (the run used a small setup script; see STATUS.md).
- `scripts/e2e-modules-off.mjs`: switches all four modules off through the platform API, waits for each cache (shop data 60 s, pages 60 s more, sitemap 5 min) and checks 404 routes, no buttons or menu items, no sitemap/llms entries, refusing BFF routes; then switches them on again and checks they are back (about 8 minutes).
- Scratch preparation: `scripts/scratch-setup-part3.mjs` (modules, body parts, home-try slots, tags, second images) and `scripts/scratch-pages-part3.mjs` (content pages), both refuse a non-local API.

## Cash on delivery and its limit
- The backend `manual` gateway is shown to customers as "Cash on delivery" (`label` on `GET /payment-methods`; the key `manual` is unchanged). No fee, no OTP.
- Super Admin only: `codMaxOrderMinor` on the shop (minor units of the shop base currency, null = no limit), set in the platform admin, shop > Payments > "Cash on delivery limit" (`PATCH /api/platform/shops/:id`). Shop owners and staff never receive it in any admin response and cannot write it.
- Exposed additively to the storefront: `maxOrderMinor` + `currency` on the manual entry of `/api/storefront/payment-methods`, and `codMaxOrderMinor` on `/api/storefront/shop`.
- Enforced at `POST /api/storefront/checkout`: grand total (with shipping, tax, tip) above the limit, or a cart in another currency than the limit, is refused `422 COD_LIMIT` (`details.onlineAvailable`). Staff-created orders are not limited.
- Checkout UI (`lib/cod.ts`): COD is disabled above the limit with "Cash on delivery is available up to ₹X. Please pay online for this order." (or "This order is above the limit for cash on delivery." when no online gateway is on); an online method is auto-selected.
- Tests: `tests/cod.test.ts`, backend `tests/cod-limit.test.js`, browser journey `scripts/e2e-cod.mjs` (scratch stack only; 35 checks).

## Known gaps (part three)
- Cast cannot be verified without a Chromecast and a registered receiver id: the sender is tested against a mock of the Cast framework and the receiver page in a normal browser.
- The default media receiver cannot zoom.
- The quick preview is a rough overlay (no perspective, plain-background photos only get a clean cut-out).
- MediaPipe prints one `INFO: Created TensorFlow Lite XNNPACK delegate` line to the console as an error-level message. It is harmless.
- Home-visit city: the backend enforces it; the page shows the shop's service cities, nothing else.


# UI pass: one field style, sign-in modal, Google button

## Form fields (one style everywhere)
- Root cause of the invisible boxes on `/try-at-home`: the global field rule listed `input[type=text]`, `[type=email]`, ... so an `<input>` with NO `type` attribute (name, address, flat, PIN, landmark, city on that page) matched nothing and fell back to Tailwind's reset (no border, no background, 26 px high). Phone and Email had a type, so only they looked fine.
- Now `app/globals.css` styles every input except checkbox/radio/range/file/hidden/button kinds, plus `select` and `textarea`, with the same rule: `--field-border` (55 % theme text colour over the surface, about 4:1, adapts to the shop theme), 44 px minimum height, gold focus ring, red border + tint when `aria-invalid="true"`, muted background when read-only or disabled, custom select chevron. Never select fields by `type=` alone again.
- Guard: `npm run e2e:ui` (`scripts/e2e-ui.mjs`, scratch stack only) opens home, shop, category, product, cart, checkout (guest and customer), login, register, verify, forgot, reset, account (profile, addresses with the form open, orders), try-at-home, content page, search panel, filters and the try-on dialog at 390 and 1280 px and, from computed styles, fails when any visible input/textarea/select has a border below 3:1 against the surface behind it, text below 4.5:1, a height under 40 px, no focus indicator, or when the page scrolls sideways; it also checks the error state of login/register and writes full-page screenshots. Run the same check with `EXTRA_TARGETS`-style additions when you add a page with a form (add it to `TARGETS`). There are no review or question forms in this storefront.
- Other defects found by looking at the screenshots: `.hero` and `.sec` used `padding: Y 0`, which removed the `.wrap` side padding (home content touched the screen edge on phones and was misaligned with the header on desktop); long shop names were cut to "Gold De..." on phones (now two lines); inline links in form notes had no underline.

## Sign-in modal
- Every login/sign-up entry point opens a modal over the current page: header account icon (next=/account), header heart for guests (next=/wishlist), wishlist heart on cards and product page (after signing in the heart is applied and the shopper stays), checkout (login-required screen and "Have an account?"), try-at-home sign-in links, try-on "Log in to save", order page "log in". They are real `<a href="/login...">` links (`components/auth/LoginLink.tsx`): without JavaScript, with a modifier key, or when accounts are off they navigate to the page.
- `lib/auth-modal.ts` (zustand: `openAuth({view, next, onDone})`), `components/auth/AuthModal.tsx` (native `<dialog>`: focus trap, Esc, backdrop click, focus returns to the opener, scroll lock, tabs Log in / Create account, views verify / forgot / reset, bottom sheet under 700 px), loaded on demand from `components/Providers.tsx`. The forms (`LoginForm`, `RegisterForm`, `VerifyForm`, `ForgotForm`, `ResetForm`) are the same components on the pages and in the modal: `components/auth/flow.tsx` supplies navigation (pages) or view switching (modal). Same BFF endpoints, httpOnly cookies, origin check and `safeNext` for `next`; after success the modal closes, the cart is claimed (server side), `onDone` runs, and the shopper is sent to `next` only when it differs from the current page.
- `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` stay (noindex, direct links, no-JS fallback; their forms need JavaScript to submit, as before).
- `scripts/e2e-auth-modal.mjs` (`PHASE=nokey` and `PHASE=key`) covers the journeys; see STATUS.md.

## Google sign-in
- The backend sends `googleClientId` in `GET /api/storefront/shop` only when the shop's `googleLogin` entitlement is on (value: the shop's own id, else the backend's `GOOGLE_CLIENT_ID` environment variable; the same fallback the token check uses). `app/layout.tsx` puts `googleLogin` and `googleClientId` in the flags.
- Entitlement on + client id: Google's own button (Google Identity Services, loaded on demand); the ID token goes to `/api/auth/google`. Entitlement on + NO client id: the same-looking "Continue with Google" button is shown on the login and register pages and in the modal and answers a click with "Google sign-in is not available right now. Please use your email." No code change is needed once the id exists (the shop data is cached; allow about two minutes).
- Where the owner sets the id: Super Admin, open the shop, Overview, field "Google client ID" (saved as `PATCH /api/platform/shops/:id { googleClientId }`); the "Google sign-in" switch is in the shop's entitlements. Alternatively set `GOOGLE_CLIENT_ID` in the backend environment (applies to every shop without its own id) and restart the backend. In Google Cloud Console create an OAuth client of type "Web application" and add the storefront address (`NEXT_PUBLIC_SITE_URL`) as an Authorised JavaScript origin.
- Not verifiable here: a real Google token. Tests use a mocked Google script and token; the backend's refusal of an unverifiable token is exercised for real.


# Scale pass: "works with 7, breaks with 700"

## Header navigation (`components/Header.tsx`, `components/CategoryMenu.tsx`, CSS block "Header navigation at any catalogue size")
- Categories come from `getCategoryTree()` (admin order: `position`, then name; the backend nests `children` when the shop has the subcategories entitlement). `getCategories()` is now the FLAT list of every depth (with `depth` and `trail`): `/c/<subcategory>` used to be a 404, and the sitemap and llms.txt skipped subcategories.
- Desktop (>= 900 px): the bar shows 1 to 5 categories (CSS tiers by viewport width: 900:1, 1000:2, 1100:3, 1150:4, 1240:5, so the server HTML is already right and nothing shifts), then a "More" button (`aria-expanded`, `aria-controls`), then "All jewellery", "Try at home" (never hidden) and the first two header pages; the other header pages are in the More panel under "Pages". `Header.fit()` (layout effect + ResizeObserver) only SHRINKS: when names are longer than typical or the browser font is large, links that do not fit move under More, so the icons are never pushed or wrapped. The nav is `overflow: hidden` in a flex slot, labels are capped at 13ch with a `title` tooltip.
- More panel: every category (grouped; subcategories expand with a chevron button, `aria-expanded`), scrollable (max 72 dvh), rendered in the server HTML (crawlable). Keyboard: ArrowDown/Up/Home/End move, Esc closes and returns focus to the button, ArrowRight/Left expand/collapse a group, Tab out closes; also closes on outside click, route change, resize. The first five panel rows duplicate the bar links and are hidden while the bar shows them.
- Phones (< 900 px): the hamburger panel starts with All jewellery / Try at home / pages, then all categories (grouped, expandable) in a scrollable panel (`max-height: 100dvh - header`).
- Footer: "Shop" (all categories, folded after 12 behind "Show all N", links stay in the HTML) and "Information" (pages, same fold). /shop and category pages: chips for the top level (or the subcategories of the current category, with a "back" chip), 10 shown, "More categories (N)" disclosure for the rest; breadcrumbs include the parent trail. Home: first 8 category tiles, then "And N more categories".

## Audit results (scratch data: 113 categories incl. 74 subcategories, 1,497 products, 100 pages, one customer with 110 orders, 180 wishlist items, 30 addresses)
Fixed:
- Home called `getAllProducts()` (up to 50 sequential backend calls) only to pick four featured pieces: now one listing call. `getAllProducts` itself fetches the remaining pages 4 at a time and no longer stops silently at 5,000 products (cap 50,000).
- `llms.txt` made one backend call PER PRODUCT (about 11 s cold for 1,500 products, minutes for 5,000): it now lists all products from the cards (about 20 ms warm). `llms-full.txt` (descriptions) is capped at the 1,000 newest products (12 parallel calls) with a note pointing to llms.txt. Sitemap chunks stay at 1,000 URLs (limit 50,000).
- Subcategory pages 404 and missing from sitemap/llms (see above).
- Long text: a 5,000-character word or a 150-character title without spaces made the page 45,000 px wide; `body { overflow-wrap: anywhere }`, card titles clamp to 3 lines, breadcrumbs truncate, long product titles get a smaller H1, `<select>` options and chips truncate. Page titles are clipped so that "title | shop name" stays near 65 characters, descriptions at 160 (`lib/seo-text.ts`).
- Wishlist rendered every saved piece at once: 24 at a time with "Show more".
- Search with no hits said "Try a higher price"; it now names the search and suggests shorter words.
- The cart count badge overflowed at 200 % browser font size (px font).
Checked and fine: 100-variant picker (native select), 10 images, 50 tags, no image (placeholder), no weight / blocked price ("Price on request"), 50 kg bar (Indian grouping up to crores), RTL and 200 % font, 320 px, orders/addresses with very long names (orders are paginated 10 per page, previews 12, bookings 10), pagination with 63 pages (compact pager: 1 ... n-1 n n+1 ... last, 40 px buttons on phones), Lighthouse mobile on the 1,500-product shop (see STATUS).
Not fixed / notes: the backend counts products per category by reading every product's `categoryIds` on each `/categories` call (30 ms at 1,500, cached 60 s by this app; revisit above about 20,000 products); the product API accepts at most 10 images per product, so a 30-image product cannot exist; karat facets are limited by the 1 to 24 range of the filter parser.

## Tests
`scripts/scratch-scale-seed.mjs` builds the stress shop on a scratch backend (needs `scripts/seed-gold-demo.js` first; run it against a throwaway Mongo replica set in Docker). `scripts/e2e-scale.mjs` (`BASE=... node scripts/e2e-scale.mjs shots`, scratch only): at 320/390/768/1280/1920 px on 25 pages no sideways overflow, header icons visible in one row, header height stable, layout shift < 0.05; More dropdown behaviour (aria, arrows, Home/End, Esc + focus, outside click, route change); phone menu (all categories, scroll, expand, closes); 200 % font and RTL; signed-in lists with 100+ items; awkward cards; meta lengths; sitemap chunks and llms.txt size and speed. Unit tests: `tests/scale.test.ts`.
