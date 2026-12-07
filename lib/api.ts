import "server-only";
import { env } from "./env";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

interface Opts {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  cartToken?: string;
  /** customer access token (Authorization: Bearer). Only ever set by server code from the httpOnly session cookie. */
  accessToken?: string;
  /** guest order token (X-Order-Token) */
  orderToken?: string;
  idempotencyKey?: string;
  /** guest try-on session id (X-Tryon-Session) and the per-job token (X-Tryon-Token), both from our httpOnly cookie */
  tryonSession?: string;
  tryonToken?: string;
  /** guest home-try booking token (X-Booking-Token) */
  bookingToken?: string;
  /** multipart body (the try-on photo); the content type is set by fetch */
  form?: FormData;
  /** seconds for the Next data cache; omit for no caching */
  revalidate?: number;
  tags?: string[];
}

export function buildQuery(query?: Opts["query"]): string {
  if (!query) return "";
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/** Raw call to the storefront API: returns the whole envelope. */
export async function sfRaw<T = unknown>(path: string, opts: Opts = {}): Promise<{ data: T; meta: Record<string, unknown> }> {
  const headers: Record<string, string> = { "X-Shop-Key": env.shopKey, Accept: "application/json" };
  if (opts.cartToken) headers["X-Cart-Token"] = opts.cartToken;
  if (opts.accessToken) headers.Authorization = `Bearer ${opts.accessToken}`;
  if (opts.orderToken) headers["X-Order-Token"] = opts.orderToken;
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
  if (opts.tryonSession) headers["X-Tryon-Session"] = opts.tryonSession;
  if (opts.tryonToken) headers["X-Tryon-Token"] = opts.tryonToken;
  if (opts.bookingToken) headers["X-Booking-Token"] = opts.bookingToken;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const init: RequestInit & { next?: { revalidate?: number; tags?: string[] } } = {
    method: opts.method || "GET",
    headers,
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  };
  if (opts.revalidate !== undefined) init.next = { revalidate: opts.revalidate, tags: opts.tags };
  else init.cache = "no-store";

  let res: Response;
  try {
    res = await fetch(`${env.apiUrl}/api/storefront${path}${buildQuery(opts.query)}`, init);
  } catch {
    throw new ApiError(503, "UNAVAILABLE", "The shop is temporarily unavailable.");
  }
  if (res.status === 204) return { data: null as T, meta: {} };
  let json: { data?: T; meta?: Record<string, unknown>; error?: { code?: string; message?: string; details?: unknown } } | null = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok || !json || json.error) {
    throw new ApiError(res.status, json?.error?.code || "ERROR", json?.error?.message || "Request failed", json?.error?.details);
  }
  return { data: json.data as T, meta: json.meta || {} };
}

export async function sf<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  return (await sfRaw<T>(path, opts)).data;
}

/** A signed image from the backend (no shop key, no cookies: the token is the credential). Returns null when the backend refuses it. */
export async function sfImage(kind: "tryon" | "cast", token: string): Promise<{ body: ArrayBuffer; type: string } | null> {
  const path = kind === "tryon" ? `/api/storefront/tryon/files/${token}` : `/api/storefront/cast/media/${token}`;
  try {
    const res = await fetch(`${env.apiUrl}${path}`, { cache: "no-store" });
    const type = res.headers.get("content-type") || "";
    if (!res.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return null;
    return { body: await res.arrayBuffer(), type };
  } catch {
    return null;
  }
}
