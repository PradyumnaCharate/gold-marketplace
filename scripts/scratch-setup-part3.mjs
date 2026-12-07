// Scratch stack setup for the part-three journeys (SCRATCH backend only): turns the modules on, maps categories to body parts, enables try-on on
// every product, opens try-at-home slots (Pune), adds tags and a second image to every other product. Pages: scripts/scratch-pages-part3.mjs.
//   API=http://localhost:4112 SEED_PASSWORD=... node scripts/scratch-setup-part3.mjs [entitlementsJson]
import fs from 'node:fs';
const API = process.env.API || 'http://localhost:4112';
if (!/localhost|127\.0\.0\.1/.test(API) || /:4000\b/.test(API)) throw new Error('refusing: API must be the scratch backend');
const B = API + '/api';
const PW = process.env.SEED_PASSWORD || 'Scratch-Pass-12345';
const j = async (m, url, tok, body, extra = {}) => {
  const r = await fetch(B + url, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
  if (!r.ok) { console.log('FAIL', m, url, r.status, t.slice(0, 400)); }
  return d?.data ?? d;
};
const plat = (await j('POST', '/platform/auth/login', null, { email: 'admin@platform.local', password: PW })).accessToken;
const shops = await j('GET', '/platform/shops?pageSize=50', plat);
const shop = (shops.items || shops).find((s) => s.slug === 'gold-demo');
const sid = shop.id || shop._id;
console.log('shop', sid);
const want = JSON.parse(process.argv[2] || '{"tryOn":true,"cast":true,"homeTry":true,"contentPages":true}');
console.log('ent', JSON.stringify(await j('PATCH', `/platform/shops/${sid}/entitlements`, plat, want)).slice(0, 200));
const owner = (await j('POST', '/admin/auth/login', null, { shopSlug: 'gold-demo', email: 'owner@gold-demo.local', password: PW })).accessToken;
const cats = await j('GET', '/admin/categories?pageSize=50', owner);
const catList = cats.items || cats;
const map = {}; for (const c of catList) map[c.id || c._id] = c.name === 'Earrings' ? 'ear' : c.name === 'Necklaces' ? 'neck' : 'hand';
console.log('cats', Object.entries(map).length);
console.log('tryon cfg', JSON.stringify(await j('PUT', `/platform/shops/${sid}/tryon-config`, plat, { provider: 'fake', bodyPartByCategory: map, limits: { guestDaily: 5, customerDaily: 15 } })).slice(0, 150));
console.log('hometry plat', JSON.stringify(await j('PUT', `/platform/shops/${sid}/home-try-config`, plat, { serviceCities: ['Pune'], maxItemsCap: 5 })).slice(0, 200));
const win = [{ start: '10:00', end: '13:00', capacity: 2 }, { start: '15:00', end: '18:00', capacity: 2 }];
console.log('hometry cfg', JSON.stringify(await j('PUT', '/admin/home-try/config', owner, { schedule: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, windows: win })), leadTimeHours: 2, maxDaysAhead: 14, maxItems: 5, cancellationCutoffHours: 4, instructions: 'Please keep an ID ready.', requireLogin: false })).slice(0, 200));
// media: second image
if (!process.env.SECOND_IMAGE) throw new Error('Set SECOND_IMAGE to a PNG file (used as the second product picture)');
const png = fs.readFileSync(process.env.SECOND_IMAGE);
const up = async () => { const f = new FormData(); f.append('file', new Blob([png], { type: 'image/png' }), 'second.png'); f.append('alt', 'Second view'); const r = await fetch(B + '/admin/media', { method: 'POST', headers: { authorization: 'Bearer ' + owner }, body: f }); const d = await r.json(); if (!r.ok) console.log('media FAIL', JSON.stringify(d).slice(0, 300)); return d.data; };
const prods = await j('GET', '/admin/products?pageSize=50', owner);
const items = prods.items || prods;
const TAGS = [['bestseller'], ['bridal', 'new'], ['new'], [], ['bestseller', 'bridal']];
let i = 0;
for (const p of items) {
  const full = await j('GET', `/admin/products/${p.id || p._id}`, owner);
  const catName = full.primaryCategory?.name || '';
  const patch = { tags: [...new Set([...(full.tags || []), ...TAGS[i % TAGS.length]])], tryOn: { enabled: true, bodyPart: null } };
  if (i % 2 === 0) { const m = await up(); patch.mediaIds = [...(full.mediaIds || (full.media || []).map((x) => x.id)), m.id || m._id].slice(0, 3); }
  const r = await j('PATCH', `/admin/products/${p.id || p._id}`, owner, patch);
  i++;
}
console.log('products patched', i);
