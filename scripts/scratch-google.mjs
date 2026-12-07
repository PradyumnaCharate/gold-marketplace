// Scratch stack only: switch the shop's googleLogin entitlement and Google client id.
//   API=http://localhost:4130 node scripts/scratch-google.mjs on [clientId]   (clientId omitted or "none" = no client id)
//   API=... node scripts/scratch-google.mjs off
const API = process.env.API || "http://localhost:4130";
if (!/localhost|127\.0\.0\.1/.test(API) || /:4000\b/.test(API)) throw new Error("refusing: API must be the scratch backend");
const PW = process.env.SEED_PASSWORD || "Scratch-Pass-12345";
const [mode, cid] = process.argv.slice(2);
const j = async (m, url, tok, body) => {
  const r = await fetch(`${API}/api${url}`, { method: m, headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${m} ${url} ${r.status} ${JSON.stringify(d).slice(0, 200)}`);
  return d?.data ?? d;
};
const plat = (await j("POST", "/platform/auth/login", null, { email: "admin@platform.local", password: PW })).accessToken;
const shops = await j("GET", "/platform/shops?pageSize=50", plat);
const shop = (shops.items || shops).find((s) => s.slug === (process.env.SHOP_SLUG || "gold-demo"));
const sid = shop.id || shop._id;
await j("PATCH", `/platform/shops/${sid}/entitlements`, plat, { googleLogin: mode === "on" });
await j("PATCH", `/platform/shops/${sid}`, plat, { googleClientId: mode === "on" && cid && cid !== "none" ? cid : "" });
console.log("googleLogin", mode, "clientId", mode === "on" && cid && cid !== "none" ? cid : "(none)");
