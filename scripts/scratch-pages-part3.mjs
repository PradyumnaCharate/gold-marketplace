// Content pages for the part-three journeys (SCRATCH backend only). API=http://localhost:4112 SEED_PASSWORD=... node scripts/scratch-pages-part3.mjs
const API = process.env.API || 'http://localhost:4112';
if (!/localhost|127\.0\.0\.1/.test(API) || /:4000\b/.test(API)) throw new Error('refusing: API must be the scratch backend');
const B = API + '/api'; const PW = process.env.SEED_PASSWORD || 'Scratch-Pass-12345';
const j = async (m, url, tok, body) => { const r = await fetch(B + url, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); if (!r.ok) console.log('FAIL', m, url, r.status, t.slice(0, 300)); try { return JSON.parse(t).data; } catch { return t; } };
const owner = (await j('POST', '/admin/auth/login', null, { shopSlug: 'gold-demo', email: 'owner@gold-demo.local', password: PW })).accessToken;
const t = (text) => ({ type: 'text', text });
const doc = (...blocks) => ({ type: 'doc', content: blocks });
const h = (text, level = 2) => ({ type: 'heading', attrs: { level }, content: [t(text)] });
const p = (text) => ({ type: 'paragraph', content: [t(text)] });
const ul = (...items) => ({ type: 'bulletList', content: items.map((x) => ({ type: 'listItem', content: [p(x)] })) });
const mk = async (body) => { const r = await j('POST', '/admin/pages', owner, body); console.log(body.path, r?.id, r?.status); return r; };
await mk({ title: 'Hallmark guide', path: '/hallmark-guide', status: 'published', excerpt: 'How to read a BIS hallmark on gold jewellery.', showInHeader: true, menuLabel: 'Hallmark guide', menuOrder: 1, redirectFrom: ['/old-hallmark'],
  contentJson: doc(h('What is a BIS hallmark?'), p('A BIS hallmark certifies the purity of gold jewellery.'), ul('BIS logo', 'Purity grade (22K916)', 'Assaying centre mark', '6-digit HUID')),
  seo: { metaTitle: 'BIS hallmark guide for gold jewellery', metaDescription: 'Learn how to read the BIS hallmark and HUID on your gold jewellery.', schemaType: 'FAQPage', faq: [{ question: 'What is HUID?', answer: 'A 6 character unique ID given to each hallmarked piece.' }, { question: 'What does 916 mean?', answer: '91.6 percent pure gold, i.e. 22 karat.' }] } });
await mk({ title: 'Shipping and delivery', path: '/policies/shipping', status: 'published', excerpt: 'Insured delivery in Pune.', showInFooter: true, menuLabel: 'Shipping', menuOrder: 2, contentJson: doc(h('Delivery'), p('We deliver insured, free of charge, within Pune.')), seo: { schemaType: 'WebPage' } });
await mk({ title: 'Jewellery care', path: '/care', status: 'published', excerpt: 'Keep your gold bright.', showInFooter: true, showInHeader: true, menuOrder: 3, contentJson: doc(h('Care tips'), p('Store each piece separately in a soft pouch.')), seo: { schemaType: 'Article', article: { authorName: 'Gold Demo Jewellers' } } });
await mk({ title: 'Privacy policy', path: '/privacy', status: 'published', showInFooter: true, menuOrder: 9, contentJson: doc(h('Privacy'), p('We keep your data safe.')), seo: { schemaType: 'PrivacyPolicy' } });
await mk({ title: 'Private notes', path: '/private-notes', status: 'published', contentJson: doc(p('Not for search engines.')), seo: { robotsIndex: false, sitemap: { include: false } } });
await mk({ title: 'Draft page', path: '/draft-page', status: 'draft', contentJson: doc(p('Draft.')) });
