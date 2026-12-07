# Live configuration log: shreenath-jewellers

Every change made to the live shop is appended here by `backend/scripts/configure-shreenath.js` (idempotent). The pre-change snapshot is `live-config-rollback.json` (no secrets).

## Temporary Super Admin (DELETE WHEN SETUP IS FINISHED)
A temporary platform account `temp-setup-admin@platform.local` was created on the live database for the setup work.
Its login is kept only in a mode-600 file outside the project and is never printed. Remove the account with:

    cd backend && node --env-file=.env scripts/temp-admin.js delete

## Changes
(none yet)

## Run 2026-12-02T11:30:49.193Z
- **Theme set to emerald and gold (12 colours + radius, gradients cleared)**
  - why: Shreenath brand palette
  - rollback: PUT /api/platform/shops/:id/theme with the shop.adminTheme in live-config-rollback.json
- **Entitlements: shipping=true, gateways.manual=true**
  - why: Pune delivery zone and manual payment
  - rollback: PATCH entitlements { shipping:false, gateways:{manual:false} }
- **Custom field making_per_g (category) created id=6b10014db704d05d4d158c15**
  - why: making charge per gram (category default, product override)
  - rollback: DELETE /api/platform/shops/6afefcfc84364815f1035168/custom-fields/6b10014db704d05d4d158c15
- **Custom field making_per_g (product) created id=6b10014db704d05d4d158c1d**
  - why: making charge per gram (category default, product override)
  - rollback: DELETE /api/platform/shops/6afefcfc84364815f1035168/custom-fields/6b10014db704d05d4d158c1d
- **Rate gold_24k created id=6b10014eb704d05d4d158c29**
  - why: live gold rate from api.dharun.dev
  - rollback: DELETE /api/platform/shops/6afefcfc84364815f1035168/pricing/rates/6b10014eb704d05d4d158c29
- **Rate gold_22k created id=6b10014eb704d05d4d158c32**
  - why: live gold rate from api.dharun.dev
  - rollback: DELETE /api/platform/shops/6afefcfc84364815f1035168/pricing/rates/6b10014eb704d05d4d158c32
- **Rate gold_18k created id=6b10014eb704d05d4d158c3b**
  - why: live gold rate from api.dharun.dev
  - rollback: DELETE /api/platform/shops/6afefcfc84364815f1035168/pricing/rates/6b10014eb704d05d4d158c3b
- **Rate gold_14k created id=6b10014fb704d05d4d158c44**
  - why: live gold rate from api.dharun.dev
  - rollback: DELETE /api/platform/shops/6afefcfc84364815f1035168/pricing/rates/6b10014fb704d05d4d158c44
- **Pricing rule "Gold jewellery price" created id=6b10014fb704d05d4d158c54**
  - why: gold jewellery price engine
  - rollback: DELETE /api/platform/shops/6afefcfc84364815f1035168/pricing/rules/6b10014fb704d05d4d158c54
- **Shipping zone Pune created id=6b10014fb704d05d4d158c5f (IN, allowedCities [Pune])**
  - why: deliver only in Pune
  - rollback: DELETE /api/platform/shops/6afefcfc84364815f1035168/shipping/zones/6b10014fb704d05d4d158c5f
- **Shipping method "Insured home delivery" created id=6b100150b704d05d4d158c6b (flat 0, 3-5 days)**
  - why: free insured delivery
  - rollback: DELETE /api/platform/shipping/methods/6b100150b704d05d4d158c6b
- **customFields.karat=22 set on 73 products (0 already had a karat)**
  - why: every item is 22K until the owner edits
  - rollback: restore each product customFields from live-config-rollback.json (products[].customFields)
- **customFields.making_per_g=0 set on 7 categories**
  - why: placeholder until owner enters real values
  - rollback: restore categories[].customFields from live-config-rollback.json
- **Shop publishable key rotated (new prefix pk_a6107); plaintext only in gold-frontend/.env.local**
  - why: fresh key for the new storefront
  - rollback: cannot restore the old key (not stored); rotate again to issue another

## Verification (2026-12-02, real API, after the configuration run)
`node --env-file=.env scripts/verify-shreenath.js --cart` -> 22 checks passed, 0 failed (read-only apart from one cart that is emptied again):
- theme is emerald and gold, gradients cleared; `deliveryAreas` = Pune only
- 4 public rates match the real IBJA API (24K 12399.6, 22K 11358, 18K 9299.7, 14K 7253.8 per gram at the time), cache headers present
- 72 of 73 live products priced dynamically, every price matches an independent calculation to the rupee; breakdown lines add up
- product `kalkatti-tops-2` has NO weight, so it is blocked (price null) until the owner enters a weight
- Pune quotes ok in several spellings (free "Insured home delivery", 3-5 days); Mumbai -> "We currently deliver only in Pune."; no city -> CITY_REQUIRED
- making charge test on live data (restored afterwards): category 500/g changes the price by weight x 500; a product override beats the category, and an override of 0 beats it too

## Still to do before launch
- Enter the real making charge per gram (incl. GST) on each category (currently 0 on all 7).
- Set a weight on `kalkatti-tops-2` and check the karat of every product (22K was applied to all).
- Delete the temporary Super Admin (see top of this file).
- Razorpay/Cashfree keys, Google client id and the storefront domain are not set yet.

## Modules run 2026-12-03T05:58:27.790Z (backend/scripts/configure-shreenath-modules.js)
- entitlements ON: tryOn, cast, homeTry, contentPages
- try-on mapping: 7 categories added to the body-part map
- try-on enabled on 73 products
- making_per_g set on 7 categories
- home try service cities: Pune
- home try weekly slots: Mon-Sat 11:00-13:00 and 16:00-19:00, capacity 2 each
- page created: /about-us (About us), published, in footer
- page created: /contact (Contact), published, in footer
- page created: /shipping-and-delivery (Shipping & delivery), published, in footer
- page created: /returns-and-exchange (Returns & exchange), published, in footer
- page created: /privacy-policy (Privacy policy), published, in footer
- page created: /terms (Terms & conditions), published, in footer
- page created: /faq (FAQ), published, in footer
- rollback: `node scripts/configure-shreenath-modules.js --restore ../gold-frontend/live-modules-rollback.json`
