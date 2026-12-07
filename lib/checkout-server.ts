import "server-only";
import type { NextResponse } from "next/server";
import type { Out } from "./bff";
import { addOrderToken, ORDERS_COOKIE } from "./orders-cookie";
import { IS_PROD } from "./env";

export interface CheckoutResponse {
  orderId: string;
  number: number | string;
  status: string;
  paymentStatus: string;
  currency: string;
  totals: Record<string, number>;
  orderToken?: string;
  payment: { provider: string; clientPayload: unknown };
}

/** What the browser may learn about a placed order: never the guest token (it goes into an httpOnly cookie). */
export function publicCheckout(r: CheckoutResponse) {
  return { orderId: r.orderId, number: r.number, status: r.status, paymentStatus: r.paymentStatus, currency: r.currency, totals: r.totals, payment: r.payment };
}

export function orderTokenCookie(res: NextResponse, current: string | undefined, orderId: string, token: string) {
  res.cookies.set(ORDERS_COOKIE, addOrderToken(current, orderId, token), { httpOnly: true, sameSite: "lax", secure: IS_PROD, path: "/", maxAge: 60 * 60 * 24 * 90 });
}

/** In-process dedupe of one checkout attempt (double click, retry after a lost response). The backend Idempotency-Key is the durable guard. */
const inflight = new Map<string, Promise<Out>>();
const done = new Map<string, { out: Out; at: number }>();
const KEEP_MS = 5 * 60_000;

export async function once(attemptId: string, run: () => Promise<Out>): Promise<Out> {
  const t = Date.now();
  for (const [k, v] of done) if (t - v.at > KEEP_MS) done.delete(k);
  const hit = done.get(attemptId);
  if (hit) return hit.out;
  const running = inflight.get(attemptId);
  if (running) return running;
  const p = run()
    .then((out) => {
      done.set(attemptId, { out, at: Date.now() });
      return out;
    })
    .finally(() => inflight.delete(attemptId));
  inflight.set(attemptId, p);
  return p;
}
