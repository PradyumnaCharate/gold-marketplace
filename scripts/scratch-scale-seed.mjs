// Scale / awkward-data seed for the SCRATCH backend only (never the live shop).
//   API=http://localhost:4140 PRODUCTS=1500 SEED_PASSWORD=... OTP_LOG=backend.log node scripts/scratch-scale-seed.mjs
// Run scripts/seed-gold-demo.js first (shop gold-demo). Adds: 40 categories (14 with subcategories, one 3 levels deep), awkward category names,
// 100 content pages, N products (some awkward: long title, RTL, markup, no image, no weight, huge weight, 10 images, 100 variants, 50 tags,
// huge description), one customer with a very long name and address, 30 addresses, 110 orders, 110 wishlist items. Writes ids to SCALE_OUT.
import fs from "node:fs";
import zlib from "node:zlib";
const API = process.env.API || "http://localhost:4140";
if (!/localhost|127\.0\.0\.1/.test(API) || /:4000\b/.test(API) || /:3100\b/.test(API)) throw new Error("refusing: API must be the scratch backend");
const B = API + "/api";
const PW = process.env.SEED_PASSWORD || "Scratch-Pass-12345";
const N = Number(process.env.PRODUCTS || 1500);
const OTP_LOG = process.env.OTP_LOG;
const OUT = process.env.SCALE_OUT || "scale-ids.json";
const j = async (m, url, tok, body, extra = {}) => {
  const r = await fetch(B + url, { method: m, headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text();
  let d;
  try { d = JSON.parse(t); } catch { d = t; }
  if (!r.ok) { console.log("FAIL", m, url, r.status, t.slice(0, 300)); return { __err: d?.error?.code || r.status }; }
  return d?.data ?? d;
};
const pool = async (items, n, fn) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); };

const plat = (await j("POST", "/platform/auth/login", null, { email: "admin@platform.local", password: PW })).accessToken;
const shops = await j("GET", "/platform/shops?pageSize=50", plat);
const shop = (shops.items || shops).find((s) => s.slug === "gold-demo");
const sid = shop.id || shop._id;
await j("PATCH", `/platform/shops/${sid}/entitlements`, plat, { tryOn: true, cast: true, homeTry: true, contentPages: true, subcategories: true, variants: true });
const owner = (await j("POST", "/admin/auth/login", null, { shopSlug: "gold-demo", email: "owner@gold-demo.local", password: PW })).accessToken;
const shopKey = fs.readFileSync(process.env.KEY_FILE, "utf8").match(/SHOP_KEY=(\S+)/)[1];

// ---- images (12 generated PNGs, uploaded once and reused)
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
function png(w, h, i) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const d = Math.hypot(x - w / 2, y - h / 2); const ring = Math.abs(d - Math.min(w, h) * (0.2 + (i % 6) * 0.03)) < 6; const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = ring ? 184 : 240 - (i % 5) * 8; raw[o + 1] = ring ? 137 : 232 - (i % 4) * 6; raw[o + 2] = ring ? 43 : 210 - (i % 3) * 10; } }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const up = async (buf, alt) => { const f = new FormData(); f.append("file", new Blob([buf], { type: "image/png" }), "img.png"); f.append("alt", alt); const r = await fetch(B + "/admin/media", { method: "POST", headers: { authorization: "Bearer " + owner }, body: f }); const d = await r.json(); if (!r.ok) throw new Error("media " + JSON.stringify(d).slice(0, 200)); return (d.data.id || d.data._id); };
const media = [];
for (let i = 0; i < 12; i++) media.push(await up(png(640, i % 3 === 0 ? 800 : 640, i), `Piece ${i + 1}`));
const wide = await up(png(1600, 400, 3), "Very wide image");
const tall = await up(png(300, 1400, 4), "Very tall image");
console.log("media", media.length + 2);

// ---- categories
const LONG_CAT = "Handcrafted temple jewellery collection with antique finish and Kundan work for weddings and festivals in the traditional South Indian style";
const names = ["Rings", "Necklaces", "Earrings", "Bangles", "Bracelets", "Pendants", "Chains", "Mangalsutra", "Nose pins", "Anklets", "Kada", "Coins and bars", "Bridal sets", "Kids jewellery", "Men's rings", "Temple jewellery", "Maang tikka", "Waist belts", "Toe rings", "Brooches", "Armlets", "Hair accessories",
  "Diamond solitaires", "Silver articles", "Pooja items", "Gift sets", "Festive offers", "Antique collection", "Lightweight daily wear", "Office wear", "Platinum", "Rose gold", "Polki and Kundan", "Navratna", "Pearl strings",
  LONG_CAT, "सोने के गहने और आभूषण संग्रह", "مجوهرات ذهبية فاخرة", "Rings & \"Bands\" <new>", "Empty category (no pieces yet)"];
const cats = [];
for (let i = 0; i < names.length; i++) {
  const c = await j("POST", "/admin/categories", owner, { name: names[i], position: i, imageMediaId: i % 5 === 4 ? null : media[i % media.length], description: i % 3 === 0 ? "A very long category description. ".repeat(40) : "Short text.", customFields: { making_per_g: 400 + (i % 7) * 40 } });
  if (!c.__err) cats.push({ id: c.id || c._id, name: names[i], idx: i });
}
const subs = [];
for (const c of cats.slice(0, 14)) {
  const k = 3 + (c.idx % 6);
  for (let s = 0; s < k; s++) {
    const sc = await j("POST", "/admin/categories", owner, { name: `${c.name.slice(0, 30)} sub ${s + 1}`, parentId: c.id, position: s, customFields: { making_per_g: 450 } });
    if (!sc.__err) subs.push({ id: sc.id || sc._id, name: sc.name, parent: c });
  }
}
// third level under the first sub
if (subs[0]) { const g = await j("POST", "/admin/categories", owner, { name: "Third level", parentId: subs[0].id, position: 0 }); if (!g.__err) subs.push({ id: g.id || g._id, name: "Third level", parent: subs[0] }); }
console.log("categories", cats.length, "sub", subs.length);
const leaf = [...cats.slice(0, -1), ...subs]; // not the empty one
const emptyCat = cats[cats.length - 1];

// ---- pages
const t = (text) => ({ type: "text", text });
const doc = (...c) => ({ type: "doc", content: c });
const para = (x) => ({ type: "paragraph", content: [t(x)] });
const pageIds = [];
await pool(Array.from({ length: 100 }, (_, i) => i), 6, async (i) => {
  const long = i === 7;
  const title = long ? "Terms and conditions of purchase, returns, exchange, buy-back, hallmarking and insured shipping for all gold and diamond jewellery" : i === 8 ? "صفحة السياسات" : `Info page ${i + 1}`;
  const r = await j("POST", "/admin/pages", owner, { title, path: `/info/page-${i + 1}`, status: "published", excerpt: "Page " + (i + 1), showInHeader: i < 40, showInFooter: i >= 30, menuLabel: long ? undefined : `Info ${i + 1}`, menuOrder: i, contentJson: doc(para("Content " + (i + 1)), para("x".repeat(i === 9 ? 3000 : 40))) });
  if (!r.__err) pageIds.push(r.id || r._id);
});
console.log("pages", pageIds.length);

// ---- products
const KARATS = [22, 22, 22, 18, 24, 14];
const rtl = "خاتم ذهب عيار ٢٢ بتصميم كلاسيكي";
const mk = (i) => {
  const c = leaf[i % leaf.length];
  const weight = Math.round((1 + ((i * 7) % 60) + ((i * 13) % 10) / 10) * 100) / 100;
  const body = {
    title: `${["Classic", "Antique", "Floral", "Lotus", "Peacock", "Twisted", "Royal", "Modern", "Minimal", "Heritage"][i % 10]} ${c.name.slice(0, 24)} ${i + 1}`,
    status: "active", primaryCategoryId: c.id, categoryIds: [c.id], mediaIds: [media[i % media.length]], weightGrams: weight, stock: 5 + (i % 30), sku: `SC-${String(i + 1).padStart(5, "0")}`,
    price: { amountMinor: 100000 }, customFields: { karat: KARATS[i % KARATS.length] }, tags: [`collection-${i % 150}`, ["bridal", "daily", "festive", "gift"][i % 4]], description: `Piece ${i + 1}. ` + "Elegant gold design. ".repeat(3),
  };
  return { body, cat: c };
};
const special = {
  longTitle: { ...mk(1).body, title: "Exquisite handcrafted 22 karat gold Kundan and Polki bridal necklace set with matching earrings, maang tikka and adjustable dori for weddings and festive occasions in the Maharashtrian style ".repeat(1).slice(0, 199), slug: "long-title-piece" },
  rtl: { ...mk(2).body, title: rtl, slug: "rtl-piece" },
  hindi: { ...mk(3).body, title: "सोने की अंगूठी क्लासिक डिज़ाइन", slug: "hindi-piece" },
  markup: { ...mk(4).body, title: `Ring <b>bold</b> & "quotes" <script>alert(1)</script>`, slug: "markup-piece", description: `<img src=x onerror=alert(1)> plain text with & ampersand` },
  noImage: { ...mk(5).body, title: "No picture piece", slug: "no-image-piece", mediaIds: [] },
  noWeight: { ...mk(6).body, title: "No weight piece", slug: "no-weight-piece", weightGrams: undefined },
  huge: { ...mk(7).body, title: "Gold bar 50 kg", slug: "huge-weight-piece", weightGrams: 50000 },
  tiny: { ...mk(8).body, title: "Tiny gold flake 0.001 g", slug: "tiny-weight-piece", weightGrams: 0.001 },
  tenImages: { ...mk(9).body, title: "Piece with ten pictures", slug: "ten-images-piece", mediaIds: [...media.slice(0, 8), wide, tall] },
  manyTags: { ...mk(10).body, title: "Piece with fifty tags", slug: "many-tags-piece", tags: Array.from({ length: 50 }, (_, k) => `tag-number-${k + 1}-with-a-long-name`) },
  hugeDesc: { ...mk(11).body, title: "Piece with a huge description", slug: "huge-description-piece", description: ("This is a very long description paragraph about a gold piece. ".repeat(40) + "\n\n").repeat(8).slice(0, 19000) },
  noSpaces: { ...mk(12).body, title: "A".repeat(150), slug: "no-spaces-title-piece", description: "B".repeat(5000) },
  oos: { ...mk(13).body, title: "Out of stock piece", slug: "out-of-stock-piece", stock: 0 },
  uncategorised: { ...mk(14).body, title: "Uncategorised piece", slug: "uncategorised-piece", primaryCategoryId: null, categoryIds: [] },
  dupTitle: { ...mk(15).body, title: "Classic Ring", slug: "classic-ring-copy" },
};
const created = {};
for (const [k, b] of Object.entries(special)) { const clean = JSON.parse(JSON.stringify(b)); const r = await j("POST", "/admin/products", owner, clean); if (!r.__err) created[k] = r.slug || clean.slug; }
// 100 variants
{
  const b = mk(16).body; delete b.price; delete b.weightGrams; delete b.stock; delete b.sku;
  const sizes = Array.from({ length: 100 }, (_, k) => `Size ${k + 6}`);
  const r = await j("POST", "/admin/products", owner, { ...b, title: "Ring with one hundred sizes", slug: "hundred-variants-piece", options: [{ name: "Size", values: sizes }], variants: sizes.map((s, k) => ({ optionValues: [{ name: "Size", value: s }], price: { amountMinor: 100000 }, weightGrams: 2 + k * 0.05, stock: k % 7 === 0 ? 0 : 5, sku: `HV-${k}` })) });
  if (!r.__err) created.hundredVariants = "hundred-variants-piece";
  const lab = Array.from({ length: 60 }, (_, k) => `Ruby grade number ${k + 1} with a very long label`);
  const r2 = await j("POST", "/admin/products", owner, { ...mk(17).body, title: "Pendant with long option labels", slug: "long-options-piece", options: [{ name: "Stone", values: lab }], variants: lab.map((s, k) => ({ optionValues: [{ name: "Stone", value: s }], price: { amountMinor: 100000 }, weightGrams: 3 + k * 0.1, stock: 5, sku: `LO-${k}` })), price: undefined, weightGrams: undefined, stock: undefined, sku: undefined });
  if (!r2.__err) created.longOptions = "long-options-piece";
}
console.log("special", Object.keys(created).length);
const all = Array.from({ length: Math.max(0, N - 20) }, (_, i) => i + 100);
let done = 0;
await pool(all, 8, async (i) => { const { body } = mk(i); const r = await j("POST", "/admin/products", owner, body); if (!r.__err) done++; if (done % 250 === 0 && !r.__err) console.log("products", done); });
console.log("products created", done);

// ---- customer: very long name and address, 30 addresses, 110 orders, 110 wishlist items
const email = "bigcustomer@example.test";
const longName = "Shrimati Lakshmi Venkata Subramaniam Ramachandran Iyer-Krishnamurthy Chandrasekharan Vishwanathan";
const sfj = async (m, url, body, tok, extra = {}) => { const r = await fetch(B + "/storefront" + url, { method: m, headers: { "content-type": "application/json", "X-Shop-Key": shopKey, ...(tok ? { authorization: "Bearer " + tok } : {}), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) }); const t2 = await r.text(); let d; try { d = JSON.parse(t2); } catch { d = t2; } if (!r.ok) { console.log("SF FAIL", m, url, r.status, t2.slice(0, 200)); return { __err: d?.error?.code || r.status }; } return d?.data ?? d; };
await sfj("POST", "/auth/register", { email, name: longName, password: PW });
await new Promise((r) => setTimeout(r, 800));
let code = null;
if (OTP_LOG) { const txt = fs.readFileSync(OTP_LOG, "utf8"); const re = new RegExp(`\\[email\\] to=${email.replace(/[.+]/g, "\\$&")} subject="[^"]*your code is (\\d{6})"`, "g"); let m; while ((m = re.exec(txt))) code = m[1]; }
let tok;
if (code) { const v = await sfj("POST", "/auth/verify-email", { email, otp: code }); tok = v.accessToken || v.tokens?.accessToken; }
if (!tok) { const l = await sfj("POST", "/auth/login", { email, password: PW }); tok = l.accessToken || l.tokens?.accessToken; }
if (!tok) throw new Error("no customer token");
const longLine = "Flat 1204, Building C-Wing, Sai Samarth Residency Co-operative Housing Society Limited, Near Shree Siddhivinayak Temple and Municipal Market, Off Senapati Bapat Road, Behind the Old Post Office";
for (let i = 0; i < 30; i++) await sfj("POST", "/account/addresses", { name: i === 0 ? longName : `Recipient ${i}`, phone: "9000000001", line1: i === 0 ? longLine : `${i} JM Road`, line2: i === 0 ? "Landmark: opposite the big blue water tank next to the bakery" : undefined, city: "Pune", region: "Maharashtra", postalCode: "411005", country: "IN", isDefaultShipping: i === 0 }, tok);
// products to order
const list = await sfj("GET", "/products?pageSize=60&sort=newest", undefined, tok);
const items = (Array.isArray(list) ? list : list.items || []).filter((p) => p.price?.amountMinor !== undefined || p.priceMinor !== undefined || true);
const detail = [];
for (const p of items.slice(0, 60)) { const d = await sfj("GET", `/products/${p.slug}`, undefined, tok); if (d.variantId || d.variants) detail.push(d); }
const cart1 = async () => { const c = await sfj("POST", "/carts", {}, tok); return c; };
let orders = 0;
const quotes = {};
await pool(Array.from({ length: 110 }, (_, i) => i), 3, async (i) => {
  const d = detail[i % detail.length];
  const vid = d.variantId || d.variants?.[0]?.id;
  if (!vid) return;
  const c = await cart1();
  const cid = c.id || c._id;
  const h = c.cartToken ? { "X-Cart-Token": c.cartToken } : {};
  const a = await sfj("POST", `/carts/${cid}/items`, { variantId: vid, quantity: 1 + (i % 3) }, tok, h);
  if (a.__err) return;
  const cur = await sfj("GET", `/carts/${cid}?country=IN&city=Pune`, undefined, tok, h);
  const mid = cur.shipping?.selectedMethodId || cur.shipping?.quotes?.[0]?.methodId;
  const r = await sfj("POST", "/checkout", { cartId: cid, name: i % 9 === 0 ? longName : "Meera", phone: "9000000001", shippingAddress: { name: longName, phone: "9000000001", line1: longLine, line2: "Landmark: opposite the big blue water tank", city: "Pune", region: "Maharashtra", postalCode: "411005", country: "IN" }, shippingMethodId: mid, paymentMethod: "manual", note: i % 10 === 0 ? "Please deliver after 6 pm, call before arriving. ".repeat(10) : undefined }, tok, { ...h, "Idempotency-Key": crypto.randomUUID() });
  if (!r.__err) orders++;
});
console.log("orders", orders);
let wl = 0;
for (const d of detail) { const vid = d.variantId || d.variants?.[0]?.id; if (!vid) continue; const r = await sfj("POST", "/wishlist/items", { variantId: vid }, tok); if (!r.__err) wl++; }
for (let pg = 2; pg <= 3; pg++) {
  const l2 = await sfj("GET", `/products?pageSize=60&page=${pg}&sort=newest`, undefined, tok);
  for (const p of (Array.isArray(l2) ? l2 : []).slice(0, 60)) { const d = await sfj("GET", `/products/${p.slug}`, undefined, tok); const vid = d.variantId || d.variants?.[0]?.id; if (vid) { const r = await sfj("POST", "/wishlist/items", { variantId: vid }, tok); if (!r.__err) wl++; } }
}
console.log("wishlist", wl);
fs.writeFileSync(OUT, JSON.stringify({ created, email, cats: cats.length, subs: subs.length, pages: pageIds.length, emptyCat: emptyCat?.name }, null, 2));
console.log("done", OUT);
