# Aurum – Gold Jewellery Store: Build Spec

Reference design: `aurum-reference.html` (open it in a browser; copy tokens, layout and component structure from it).
Stack: Next.js (App Router) + Node.js. Existing backend APIs (catalogue, cart, orders, auth, payments) are already built and are out of scope here.

---

## 1. Product summary

Home-delivered gold jewellery store. Customers browse photos (2–3 images per item), preview a piece on their own photo (AI-generated "try-on"), cast images to a TV, and book home delivery / home try-on.

AR is deliberately NOT used (no 3D models available). Try-on is image-based.

---

## 2. FRONTEND

### 2.1 Tech choices
- Next.js 14+ App Router, TypeScript, React Server Components for catalogue pages, client components only for try-on, cast, cart, filters.
- Tailwind CSS with the design tokens below mapped into `tailwind.config`.
- `next/font/google` for Cormorant Garamond and Manrope (no render-blocking font links).
- `next/image` for all product photos (AVIF/WebP, responsive `sizes`, blur placeholder).
- State: Zustand (cart, wishlist, try-on session); TanStack Query for API data.
- Forms: React Hook Form + Zod.
- Icons: lucide-react. Animation: CSS first; Framer Motion only for modal and drawer.
- Accessibility: semantic HTML, visible focus, `prefers-reduced-motion`, WCAG AA contrast, alt text on every photo.

### 2.2 Design tokens (FINAL: Emerald and gold only. No theme switcher, no other themes)
| Token | Value | Use |
|---|---|---|
| ivory | #FBFAF6 | page background |
| paper | #FFFFFF | cards, modals |
| ink | #1C1B18 | text |
| muted | #6B685F | secondary text |
| green | #123B34 | primary buttons, trust band, logo |
| green-2 | #1E5248 | hover / dividers on green |
| gold | #B8892B | accents, try-on CTA, focus ring |
| gold-soft | #EBDDB6 | hover fills, rate bar text |
| line | #E7E2D3 | borders |

Radii: 6px (inputs), 12px (cards, modals), 999px (buttons, chips). Max content width 1200px, side padding 20px.

### 2.3 Typography (FINAL: Cormorant Garamond + Manrope only)
- Display / headings: **Cormorant Garamond** 500–700. h1 `clamp(2.4rem, 6vw, 4.4rem)`, h2 `clamp(1.8rem, 3.5vw, 2.6rem)`, h3 1.3rem, line-height 1.1.
- Body / UI: **Manrope** 400–600, 16px base, line-height 1.6.
- Prices and weights use Manrope 600. Sentence case everywhere; no all-caps labels.

### 2.4 Breakpoints and responsive rules
| Range | Layout |
|---|---|
| < 700px (small) | 2-column product grid, hamburger menu, category chips scroll horizontally, try-on modal is full-width stacked, filters in bottom sheet |
| 700–1049px (medium) | 3-column grid, hamburger menu below 900px, try-on modal two columns from 760px |
| ≥ 1050px (large) | 4-column grid, inline nav, sticky filter sidebar optional |

Touch targets at least 44px. Test at 360, 390, 768, 1024, 1280 widths. No horizontal page scroll.

### 2.5 Pages and routes
1. `/` Home: rate bar, hero, trust strip, featured collection, "try at home in three steps" band.
2. `/c/[category]` Listing: chips, filters (occasion, weight range, purity 18K/22K/24K, price, metal colour), sort, pagination or infinite scroll.
3. `/account/previews` **My previews**: grid of the try-on images the customer saved, with product link, body part, date, download, delete, cast to TV, add product to cart. Login required.
4. `/p/[slug]` Product detail:
   - image gallery with zoom and swipe (2–3 images)
   - weight, purity, making charges, live price breakdown (gold rate × weight + making + GST)
   - **Try it on** button, **Cast to TV** button, add to cart, add to home-try shortlist
   - hallmark and certificate info, delivery and return policy, ring or chain sizer link
5. `/try-at-home` Shortlist (max 5), slot picker, address.
6. `/cart`, `/checkout`, `/account`, `/orders/[id]` (use existing APIs).
7. Content pages: gold rate, hallmark guide, care, sizer, FAQs, policies.

### 2.6 Global components
- **RateBar**: live 22K/24K gold rate, refreshes every few minutes.
- **Header**: sticky, blurred ivory background, logo, nav, search, wishlist, cart. Mobile drawer.
- **ProductCard**: square image, hover swaps to 2nd image (desktop), badge (New, Bestseller, Bridal), name, purity · weight, price, "Try it on" button.
- **FilterBar / FilterSheet**, **CategoryChips**, **Gallery**, **PriceBreakdown**, **TrustStrip**, **SlotPicker**, **Toast**, **Footer**.
- Skeleton loaders for grid and gallery.

### 2.7 Try-on feature (client side)
Component: `<TryOnModal product />` (native `<dialog>` or Radix Dialog).

Flow:
1. Choose body part: **Ear / Neck / Hand**. Only show options valid for the product category (earrings → ear, necklace → neck, ring/bangle → hand).
2. Provide photo: upload or camera capture (`<input type="file" accept="image/*" capture="user">` or `getUserMedia`). Show framing tips per body part (clear, well lit, ear visible, hair tucked back, etc.).
3. Consent checkbox (required): photo used only for this preview, deleted within 24 hours.
4. Client-side checks before upload:
   - resize longest side to ~1280px, convert to JPEG, strip EXIF (`canvas`), max ~4MB
   - quick quality check with **MediaPipe Tasks Vision** (face landmarker for ear and neck, hand landmarker for hand): reject if no face/hand found or too small, and tell the user exactly what to fix
5. `POST /api/tryon` (see backend), receive `jobId`; poll `GET /api/tryon/:jobId` every 1.5s (or SSE). Show progress state and cancel.
6. Show result next to the product photo with a before/after slider. Label **"AI preview"** on the image. Show disclaimer: "Size and shade may differ from the real piece."
7. Actions: **Save to my account** (requires login; guests are asked to log in, and the result is kept while they do), Regenerate (counts toward limit), Save to shortlist, Cast to TV, Download, Delete.
   Unsaved results expire automatically (see 3.6). Saved results show in `/account/previews`, with a "Saved" state on the button.
8. Error states: no face found, image too dark, daily limit reached, generation failed (offer retry and the simple overlay fallback).
9. Show remaining tries (e.g. "3 previews left today").

Fallback mode ("Quick preview"): a free client-side overlay of a transparent-background product PNG on the photo, positioned with MediaPipe landmarks. Use it when the AI service is down or the limit is reached.

### 2.8 Cast to TV (client side)
- Load the Google Cast sender script on demand: `https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1` (client-only, after user interacts).
- Use Chrome Web Sender (`cast.framework`) with the registered **receiver application ID** from env `NEXT_PUBLIC_CAST_APP_ID`.
- UI: a Cast button on product page, gallery and try-on result. Clicking opens the browser's device picker, so user permission is implicit. Never auto-connect.
- Send messages over a custom namespace (e.g. `urn:x-cast:com.aurum.gallery`) with: `{type:"show", imageUrl, title, caption}`, `{type:"next"}`, `{type:"prev"}`, `{type:"zoom", level}`, `{type:"clear"}`.
- The phone becomes the remote: swipe to change image, buttons to zoom. Show "Casting to <device name>" bar with a Stop button.
- Only send short-lived signed image URLs. Never send the customer's own photo to a TV unless they tap Cast on their try-on result.
- Feature detect: hide the button if Cast is unsupported (Safari on iOS has limited support, so also offer a "Full-screen" fallback and AirPlay hint).
- Handle session end, device disconnect and reconnect.

### 2.9 Performance and quality
- Product images served via CDN, AVIF/WebP, lazy loaded below the fold, priority for hero and first row.
- LCP under 2.5s on mid-range mobile; keep MediaPipe and Cast scripts out of the initial bundle (dynamic import).
- SEO: metadata per page, JSON-LD `Product` schema with price and availability, sitemap, canonical URLs.
- Analytics events: try_on_started, try_on_succeeded, try_on_failed, cast_started, add_to_cart_after_tryon.
- Privacy: cookie consent, clear privacy text near upload.

### 2.10 Folder suggestion
```
app/(shop)/page.tsx, c/[category]/page.tsx, p/[slug]/page.tsx
components/ui, components/shop, components/tryon, components/cast
lib/tryon (client checks, resize), lib/cast (sender wrapper), lib/mediapipe
```

---

## 3. BACKEND (only AI try-on and cast)

### 3.1 Services
- Node.js service (Next.js route handlers or separate Express/Fastify service) for try-on jobs.
- Queue and worker: BullMQ + Redis (jobs run in a worker, not in the request).
- Object storage (S3-compatible) for uploads and results, private bucket, signed URLs only.
- Database table for jobs and consent records.
- **Google Cloud Vertex AI** (not the Vertex AI Developer API) for image generation, via the Google Gen AI SDK (`@google/genai`) in Vertex mode, or the Vertex AI SDK. Authenticate with a **service account key** and the **project ID** (see 3.9). Confirm the current image model ID, its supported regions and pricing in the Vertex AI docs before building, and keep them in env vars.

### 3.2 Endpoints
| Method | Path | Purpose |
|---|---|---|
| POST | `/api/tryon` | multipart: user photo, `productId`, `bodyPart`, `consent=true`. Returns `{jobId}` |
| GET | `/api/tryon/:jobId` | status (`queued`, `running`, `done`, `failed`) and signed result URL |
| DELETE | `/api/tryon/:jobId` | delete photo and result immediately |
| GET | `/api/tryon/quota` | remaining tries for the user or session |
| POST | `/api/tryon/:jobId/save` | login required; copies the result into the customer's saved gallery (no expiry) |
| GET | `/api/tryon/saved` | login required; paginated list of the customer's saved previews with signed URLs |
| DELETE | `/api/tryon/saved/:id` | deletes one saved preview and its file |
| POST | `/api/cast/sign` | returns short-lived signed image URLs for the TV receiver |

### 3.3 Request validation
- Require explicit consent flag; store consent timestamp, IP hash and policy version.
- Accept JPEG/PNG/WebP only; verify by magic bytes, not extension; max 6MB; re-encode with `sharp`; strip EXIF and GPS.
- Reject images with minors-safety or nudity concerns using an image moderation step before generation; reject if the AI response is blocked.
- Verify `bodyPart` is allowed for the product category.

### 3.4 Generation pipeline (worker)
1. Load user photo and the product's best 1–2 photos (clean angle on plain background) from storage.
2. Build the prompt from a template (below) with product details: category, metal, weight, approximate dimensions in mm, stones.
3. Call the Vertex AI image model with: user photo + product photo(s) + prompt. Request one image output.
4. Post-process with `sharp`: resize to max 1280px, add small "AI preview" watermark, convert to WebP/JPEG.
5. Save result, mark job `done`, schedule deletion.
6. On failure or safety block: retry once, then mark `failed` with a user-friendly reason code.

Prompt template (adjust per body part):
```
Edit the first image (a customer photo). Add the jewellery shown in the second image
to the customer's {bodyPart}, as it would really be worn.
- Keep the person, pose, skin tone, lighting, background and hair exactly unchanged.
- Reproduce the jewellery exactly: same design, shape, gold colour, stones and finish. Do not invent or alter details.
- Real-world size: {category}, about {widthMm} mm wide and {heightMm} mm long. Scale it correctly against the {bodyPart}.
- Match lighting and add natural contact shadows and reflections on the gold.
- Output a single photorealistic image, no text, no watermark, no extra jewellery.
```
Store the prompt version with each job so results can be compared when you tune it.

### 3.5 Quality and cost controls
- Rate limits: per user and per IP (for example 5 previews per day for guests, higher for logged-in users). Return remaining count.
- Cache by hash of (user photo hash + productId + bodyPart + prompt version) to avoid paying twice.
- Job timeout (about 60s), concurrency cap on workers, queue backpressure message to the user.
- Log cost per job, latency and failure reasons; track "result accepted vs regenerated" to tune prompts.
- Keep a per-product flag `tryOnEnabled` and per-product `dimensionsMm`; start with the top ~50 products and expand.
- Feature flag to switch off AI and fall back to the client overlay.

### 3.6 Privacy and retention
- **Customer's original photo:** deleted as soon as the job finishes (or within 24 hours at the latest), unless the customer ticks a separate option "Keep my photo to try more items". "Delete now" always works.
- **Unsaved results:** auto-deleted after 24 hours (storage lifecycle rule plus cleanup job).
- **Saved results:** stored tied to the customer's account (`saved_previews` table: id, userId, productId, bodyPart, storageKey, createdAt). Kept until the customer deletes them or deletes their account. Show a clear limit (for example 50 saved previews per account).
- Saving needs consent that says the result image is stored in their account. Keep consent version and timestamp.
- Only the owning user can list, view or delete a saved preview (check `userId` on every request). Use private storage and short-lived signed URLs, never public URLs.
- Account deletion deletes all saved previews and photos.
- Do not use customer photos or results for training or marketing. Do not log images or signed URLs.
- Encrypt storage at rest.

### 3.7 Cast backend and receiver
- Build a small **Custom Web Receiver** page (static HTML + JS) using the Cast Web Receiver SDK (`cast_receiver_framework.js`, CAF v3). It shows a full-screen image, caption and a gentle crossfade, and listens on the custom namespace for `show`, `next`, `prev`, `zoom` and `clear`.
- Host the receiver on HTTPS (same domain, e.g. `https://cast.yourdomain.com`).
- Register it in the Google Cast SDK Developer Console as a Custom Receiver to get the application ID; register test devices while developing (new registrations take several minutes and the device needs a reboot).
- `/api/cast/sign` checks the user session and returns signed image URLs that expire in a few minutes. The receiver must fetch images without cookies, so signed URLs are required.
- The receiver must work on a TV with no login. Show a short idle screen with the brand logo.

### 3.8 Env variables
```
# Vertex AI
GOOGLE_CLOUD_PROJECT=            # project ID
GOOGLE_CLOUD_LOCATION=           # region supported by the chosen image model
VERTEX_IMAGE_MODEL=              # current image model ID from Vertex AI docs
GOOGLE_SERVICE_ACCOUNT_JSON=     # service account key JSON (from secret manager), or a path in GOOGLE_APPLICATION_CREDENTIALS
# Other
REDIS_URL=
STORAGE_BUCKET= / STORAGE_ENDPOINT= / STORAGE_KEY= / STORAGE_SECRET=
TRYON_DAILY_LIMIT_GUEST=5
TRYON_DAILY_LIMIT_USER=15
TRYON_RETENTION_HOURS=24
TRYON_MAX_SAVED_PER_USER=50
NEXT_PUBLIC_CAST_APP_ID=
```

### 3.9 Vertex AI setup (service account + project ID)
1. In Google Cloud, create or pick a project and note the **project ID**. Enable billing and the **Vertex AI API**.
2. Create a **service account** for this app and grant only the role needed to call models (for example `Vertex AI User`). Create a JSON key.
3. Store the key in a secret manager or server env var. **Never** commit it, put it in `NEXT_PUBLIC_*` variables, or send it to the browser. All Vertex calls happen only in the server or worker.
4. Initialise the client in server code only, in Vertex mode with the project and location, passing credentials from the service account JSON:
```ts
import { GoogleGenAI } from "@google/genai";
const ai = new GoogleGenAI({
  vertexai: true,
  project: process.env.GOOGLE_CLOUD_PROJECT!,
  location: process.env.GOOGLE_CLOUD_LOCATION!,
  googleAuthOptions: { credentials: JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON!) },
});
```
   Check the current SDK docs for exact option names, because they can change between versions.
5. Set a **budget alert and quota** in Google Cloud, rotate the key periodically, and prefer Workload Identity or attached service accounts instead of key files if you host on Google Cloud.
6. Wrap the model call in one file (`lib/tryon/provider.ts`) so the model or provider can be changed later without touching the rest of the code.

---

## 4. Suggested build order
1. Design tokens, layout, header, home, listing, product detail (static data first).
2. Gallery, filters, price breakdown, cart integration with the existing APIs.
3. Client-side quick preview overlay (MediaPipe) for ear and neck.
4. AI try-on: upload, job queue, worker, result UI, quotas, deletion.
5. Cast sender + receiver, signed URLs, fallback full-screen mode.
6. Try-at-home booking, polish, SEO, performance and accessibility pass.

## 5. Acceptance checks
- Works and looks right at 360, 768 and 1280 widths with no horizontal scroll.
- Try-on result labelled "AI preview"; photo deleted after 24 hours or on request.
- Cast works from Chrome on Android with a Chromecast; fallback exists elsewhere.
- Lighthouse performance 85+ on mobile for home and product pages.
