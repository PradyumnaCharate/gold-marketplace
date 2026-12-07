/** Guest order tokens: one httpOnly cookie holding a small id -> token map (newest last). Never in a URL. */
export const ORDERS_COOKIE = "gf_orders";
const MAX = 8;

export function parseOrderTokens(raw: string | undefined | null): Record<string, string> {
  if (!raw) return {};
  try {
    const j = JSON.parse(raw);
    if (!j || typeof j !== "object" || Array.isArray(j)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(j)) if (/^[a-f\d]{24}$/i.test(k) && typeof v === "string" && v.length >= 10 && v.length <= 200 && /^[\w-]+$/.test(v)) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

export function addOrderToken(raw: string | undefined | null, id: string, token: string): string {
  const cur = parseOrderTokens(raw);
  delete cur[id];
  const entries = [...Object.entries(cur), [id, token] as [string, string]].slice(-MAX);
  return JSON.stringify(Object.fromEntries(entries));
}
