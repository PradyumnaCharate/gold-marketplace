import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { ApiError, sf } from "./api";
import { IS_PROD } from "./env";
import type { Cart } from "./types";

export const CART_ID = "gf_cart";
export const CART_TOKEN = "gf_cart_token";
const MAX_AGE = 60 * 60 * 24 * 30;

export const emptyCart = (): Cart => ({
  id: null,
  itemCount: 0,
  currency: "INR",
  lines: [],
  subtotalMinor: 0,
  discountMinor: 0,
  shippingMinor: 0,
  taxMinor: 0,
  grandTotalMinor: 0,
  warnings: [],
});

export function readCartCookies(req: NextRequest): { id?: string; token?: string } {
  const id = req.cookies.get(CART_ID)?.value;
  const token = req.cookies.get(CART_TOKEN)?.value;
  // the id goes into a backend path: only a well-formed ObjectId is ever used
  return { id: id && /^[a-f\d]{24}$/i.test(id) ? id : undefined, token: token && token.length <= 300 && /^[\w.~-]+$/.test(token) ? token : undefined };
}

const opts = { httpOnly: true, sameSite: "lax" as const, secure: IS_PROD, path: "/", maxAge: MAX_AGE };

/** A customer-owned cart has no guest token: it is reached with the session only. */
export function writeCartCookies(res: NextResponse, id: string, token?: string | null) {
  res.cookies.set(CART_ID, id, opts);
  if (token) res.cookies.set(CART_TOKEN, token, opts);
  else res.cookies.set(CART_TOKEN, "", { ...opts, maxAge: 0 });
}

export function clearCartCookies(res: NextResponse) {
  res.cookies.set(CART_ID, "", { ...opts, maxAge: 0 });
  res.cookies.set(CART_TOKEN, "", { ...opts, maxAge: 0 });
}

/** Never leak the token to the browser. */
export function publicCart(raw: Cart & { cartToken?: string }): Cart {
  const { cartToken: _t, ...rest } = raw;
  void _t;
  return rest as Cart;
}

export interface PriceCtx {
  city?: string;
  methodId?: string;
}

export async function fetchCart(access: string | undefined, id: string, token: string | undefined, p: PriceCtx = {}): Promise<Cart> {
  const query: Record<string, string> = {};
  if (p.city) {
    query.country = "IN";
    query.city = p.city;
  }
  if (p.methodId) query.shippingMethodId = p.methodId;
  const raw = await sf<Cart>(`/carts/${id}`, { cartToken: token, accessToken: access, query });
  return publicCart(raw);
}

export const cartGone = (e: unknown) => e instanceof ApiError && (e.status === 404 || e.status === 403 || e.status === 401);

/** Existing cart from the cookies, or a new one (guest: with a token; signed in: owned by the customer). */
export async function ensureCart(req: NextRequest, access: string | undefined): Promise<{ id: string; token?: string; cookies?: (res: NextResponse) => void }> {
  const c = readCartCookies(req);
  if (c.id && (c.token || access)) return { id: c.id, token: c.token };
  const created = await sf<{ id: string; cartToken?: string | null }>("/carts", { method: "POST", body: {}, accessToken: access });
  return { id: created.id, token: created.cartToken || undefined, cookies: (res) => writeCartCookies(res, created.id, created.cartToken) };
}

/** After login: the guest cart becomes the customer's. Failures are harmless (cart owned, expired, none). */
export async function claimGuestCart(req: NextRequest, access: string): Promise<"claimed" | "none"> {
  const c = readCartCookies(req);
  if (!c.id || !c.token) return "none";
  try {
    await sf(`/carts/${c.id}/claim`, { method: "POST", cartToken: c.token, accessToken: access, body: undefined });
    return "claimed";
  } catch {
    return "none";
  }
}
