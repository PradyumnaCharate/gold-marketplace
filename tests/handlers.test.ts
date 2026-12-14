import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const sfMock = vi.fn();
vi.mock("@/lib/api", async () => {
  class ApiError extends Error {
    constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
  }
  return { ApiError, sf: (...a: unknown[]) => sfMock(...a), sfRaw: vi.fn() };
});
vi.mock("@/lib/catalog", () => ({ getProduct: vi.fn(async () => ({ variantId: "6b100a5bcf919cd47ccc27f3" })) }));

const ORIGIN = "http://localhost:3100";
const req = (path: string, init: { method?: string; body?: unknown; origin?: string | null; cookie?: string } = {}) =>
  new NextRequest(`${ORIGIN}${path}`, {
    method: init.method || "POST",
    headers: { "content-type": "application/json", ...(init.origin === null ? {} : { origin: init.origin ?? ORIGIN }), ...(init.cookie ? { cookie: init.cookie } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
const setCookies = (res: Response) => res.headers.getSetCookie();

beforeEach(() => {
  sfMock.mockReset();
});

describe("google sign-in route handler (mocked backend)", () => {
  it("sends the ID token to the backend and stores only the session, in httpOnly cookies", async () => {
    const { POST } = await import("@/app/api/auth/google/route");
    sfMock.mockImplementation(async (path: string) => {
      if (path === "/auth/google") return { accessToken: "AT-123", refreshToken: "RT-456", customer: { id: "c1", email: "g@example.test", name: "G" } };
      throw new Error("unexpected " + path);
    });
    const idToken = "eyJ".padEnd(40, "x");
    const res = await POST(req("/api/auth/google", { body: { idToken } }));
    expect(res.status).toBe(200);
    expect(sfMock).toHaveBeenCalledWith("/auth/google", { method: "POST", body: { idToken } });
    const body = await res.json();
    expect(JSON.stringify(body)).not.toMatch(/AT-123|RT-456/);
    expect(body.data.customer.email).toBe("g@example.test");
    const c = setCookies(res);
    const at = c.find((x) => x.startsWith("gf_at="))!;
    const rt = c.find((x) => x.startsWith("gf_rt="))!;
    for (const x of [at, rt]) expect(x).toMatch(/HttpOnly/i), expect(x).toMatch(/SameSite=lax/i);
    expect(c.find((x) => x.startsWith("gf_in="))).not.toMatch(/HttpOnly/i);
    expect(res.headers.get("cache-control")).toMatch(/no-store/);
  });
  it("claims the guest cart and drops the guest token", async () => {
    const { POST } = await import("@/app/api/auth/google/route");
    sfMock.mockImplementation(async (path: string) => (path === "/auth/google" ? { accessToken: "AT", refreshToken: "RT", customer: { id: "c1" } } : {}));
    const res = await POST(req("/api/auth/google", { body: { idToken: "x".repeat(30) }, cookie: "gf_cart=6b100a5bcf919cd47ccc27f3; gf_cart_token=guesttokenguesttoken" }));
    expect(sfMock).toHaveBeenCalledWith("/carts/6b100a5bcf919cd47ccc27f3/claim", expect.objectContaining({ method: "POST", accessToken: "AT", cartToken: "guesttokenguesttoken" }));
    expect((await res.json()).data.cartClaimed).toBe(true);
    expect(setCookies(res).some((c) => c.startsWith("gf_cart_token=;") || /gf_cart_token=; /.test(c) || /gf_cart_token=(;|$)/.test(c))).toBe(true);
  });
  it("backend refusal (Google not configured / bad token) is passed on plainly; bad body 400; cross-origin 403", async () => {
    const { POST } = await import("@/app/api/auth/google/route");
    const { ApiError } = await import("@/lib/api");
    sfMock.mockImplementation(async () => { throw new ApiError(422, "GOOGLE_NOT_CONFIGURED", "Google sign-in is not configured for this shop"); });
    const refused = await (await POST(req("/api/auth/google", { body: { idToken: "x".repeat(30) } }))).json();
    expect(refused.error).toMatchObject({ code: "GOOGLE_NOT_CONFIGURED", message: "Google sign-in is not configured for this shop" });
    expect((await POST(req("/api/auth/google", { body: { idToken: "short" } }))).status).toBe(400);
    expect((await POST(req("/api/auth/google", { body: { idToken: "x".repeat(30) }, origin: "http://evil.example" }))).status).toBe(403);
    expect((await POST(req("/api/auth/google", { body: { idToken: "x".repeat(30), extra: 1 } }))).status).toBe(400);
  });
});

describe("login handler", () => {
  it("returns session tokens for client storage and sets fallback cookies", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    sfMock.mockImplementation(async (path: string) => (path === "/auth/login" ? { accessToken: "AT-SECRET", refreshToken: "RT-SECRET", customer: { id: "c" } } : {}));
    const res = await POST(req("/api/auth/login", { body: { email: "a@b.co", password: "x" } }));
    const body = await res.json();
    expect(body.data.session).toEqual({ accessToken: "AT-SECRET", refreshToken: "RT-SECRET" });
    expect(setCookies(res).some((c) => c.startsWith("gf_at=AT-SECRET"))).toBe(true);
  });
  it("wrong password is HTTP 200 with the API message; rate limit text is plain", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const { ApiError } = await import("@/lib/api");
    sfMock.mockImplementationOnce(async () => { throw new ApiError(401, "UNAUTHENTICATED", "Invalid email or password"); });
    const a = await POST(req("/api/auth/login", { body: { email: "a@b.co", password: "x" } }));
    expect(a.status).toBe(200);
    expect((await a.json()).error.message).toBe("Invalid email or password");
    sfMock.mockImplementationOnce(async () => { throw new ApiError(429, "RATE_LIMITED", "Too many requests"); });
    expect((await (await POST(req("/api/auth/login", { body: { email: "a@b.co", password: "x" } }))).json()).error.message).toBe("Too many requests");
  });
});

describe("session refresh in handlers", () => {
  it("refreshes a missing access token, retries, and sets the rotated cookies", async () => {
    const { GET } = await import("@/app/api/wishlist/route");
    sfMock.mockImplementation(async (path: string, o: { accessToken?: string }) => {
      if (path === "/auth/refresh") return { accessToken: "NEW-AT", refreshToken: "NEW-RT" };
      if (path === "/wishlist") return o.accessToken === "NEW-AT" ? { count: 0, items: [] } : Promise.reject(new Error("no token"));
      return {};
    });
    const res = await GET(req("/api/wishlist", { method: "GET", origin: null, cookie: "gf_rt=old-refresh-token-1" }));
    expect((await res.json()).data.count).toBe(0);
    expect(setCookies(res).find((c) => c.startsWith("gf_rt="))).toContain("NEW-RT");
  });
  it("a refresh the backend rejects (reuse) clears the session and answers 200 { error }", async () => {
    const { GET } = await import("@/app/api/wishlist/route");
    const { ApiError } = await import("@/lib/api");
    sfMock.mockImplementation(async () => { throw new ApiError(401, "UNAUTHENTICATED", "Refresh token reuse detected"); });
    const res = await GET(req("/api/wishlist", { method: "GET", origin: null, cookie: "gf_rt=used-refresh-token-1" }));
    const c = setCookies(res);
    expect(c.find((x) => x.startsWith("gf_rt="))).toMatch(/Max-Age=0/);
    expect((await res.json()).error.code).toBe("UNAUTHENTICATED");
  });
  it("no session at all: 401 style error without calling the backend", async () => {
    const { GET } = await import("@/app/api/wishlist/route");
    const res = await GET(req("/api/wishlist", { method: "GET", origin: null }));
    expect((await res.json()).error.code).toBe("UNAUTHENTICATED");
    expect(sfMock).not.toHaveBeenCalled();
  });
});

describe("checkout handler", () => {
  const body = (over = {}) => ({ attemptId: crypto.randomUUID(), email: "g@example.test", name: "G", phone: "9876543210", shippingAddress: { line1: "1 Road", city: "Pune", postalCode: "411001" }, shippingMethodId: "6b100a5bcf919cd47ccc27c5", paymentMethod: "manual", expectedTotalMinor: 5000, ...over });
  const cookie = "gf_cart=6b100a5bcf919cd47ccc27f3; gf_cart_token=guesttokenguesttoken";
  const cart = { id: "c", lines: [{ variantId: "v", title: "Ring", quantity: 1 }], grandTotalMinor: 5000, itemCount: 1 };
  it("forwards a fresh Idempotency-Key per attempt, stores the order token httpOnly, never returns it, clears the cart for manual orders", async () => {
    const { POST } = await import("@/app/api/checkout/route");
    sfMock.mockImplementation(async (path: string) => {
      if (path.startsWith("/carts/")) return cart;
      if (path === "/checkout") return { orderId: "6b100a5bcf919cd47ccc27aa", number: 1001, status: "placed", paymentStatus: "unpaid", currency: "INR", totals: { grandTotalMinor: 5000 }, orderToken: "SECRET-ORDER-TOKEN", payment: { provider: "manual", clientPayload: null } };
      return {};
    });
    const b = body();
    const res = await POST(req("/api/checkout", { body: b, cookie }));
    const text = await res.text();
    expect(text).not.toContain("SECRET-ORDER-TOKEN");
    const call = sfMock.mock.calls.find((c) => c[0] === "/checkout")!;
    expect(call[1].idempotencyKey).toBe(b.attemptId);
    expect(call[1].body.cartId).toBe("6b100a5bcf919cd47ccc27f3");
    expect(call[1].body.shippingAddress.country).toBe("IN");
    expect(call[1].body.expectedTotalMinor).toBeUndefined();
    const c = setCookies(res);
    expect(c.find((x) => x.startsWith("gf_orders="))).toMatch(/HttpOnly/i);
    expect(decodeURIComponent(c.find((x) => x.startsWith("gf_orders="))!)).toContain("SECRET-ORDER-TOKEN");
    expect(c.find((x) => x.startsWith("gf_cart="))).toMatch(/Max-Age=0/);
  });
  it("double submit of one attempt reaches the backend once", async () => {
    const { POST } = await import("@/app/api/checkout/route");
    let n = 0;
    sfMock.mockImplementation(async (path: string) => {
      if (path.startsWith("/carts/")) return cart;
      if (path === "/checkout") { n++; await new Promise((r) => setTimeout(r, 30)); return { orderId: "6b100a5bcf919cd47ccc27ab", number: 1, status: "placed", paymentStatus: "unpaid", currency: "INR", totals: {}, payment: { provider: "manual", clientPayload: null } }; }
      return {};
    });
    const b = body();
    const [x, y] = await Promise.all([POST(req("/api/checkout", { body: b, cookie })), POST(req("/api/checkout", { body: b, cookie }))]);
    expect(n).toBe(1);
    expect((await x.json()).data.orderId).toBe((await y.json()).data.orderId);
  });
  it("price moved: nothing is ordered and the new cart is returned", async () => {
    const { POST } = await import("@/app/api/checkout/route");
    sfMock.mockImplementation(async (path: string) => (path.startsWith("/carts/") ? { ...cart, grandTotalMinor: 6000 } : {}));
    const j = await (await POST(req("/api/checkout", { body: body(), cookie }))).json();
    expect(j.error.code).toBe("PRICE_CHANGED");
    expect(j.error.details.cart.grandTotalMinor).toBe(6000);
    expect(sfMock.mock.calls.some((c) => c[0] === "/checkout")).toBe(false);
  });
  it("backend refusals reach the browser untouched (stock, delivery area)", async () => {
    const { POST } = await import("@/app/api/checkout/route");
    const { ApiError } = await import("@/lib/api");
    sfMock.mockImplementation(async (path: string) => {
      if (path.startsWith("/carts/")) return cart;
      throw new ApiError(422, "OUT_OF_STOCK", "Not enough stock", [{ variantId: "v", requested: 4, available: 1 }]);
    });
    const j = await (await POST(req("/api/checkout", { body: body(), cookie }))).json();
    expect(j.error).toMatchObject({ code: "OUT_OF_STOCK", details: [{ variantId: "v", requested: 4, available: 1 }] });
  });
  it("gateway orders keep the cart and return the client payload only", async () => {
    const { POST } = await import("@/app/api/checkout/route");
    sfMock.mockImplementation(async (path: string) => (path.startsWith("/carts/") ? cart : { orderId: "6b100a5bcf919cd47ccc27ac", number: 2, status: "pending_payment", paymentStatus: "unpaid", currency: "INR", totals: {}, orderToken: "TOK-TOK-TOK-TOK", payment: { provider: "razorpay", clientPayload: { keyId: "k", orderId: "o", amount: 1, currency: "INR" } } }));
    const res = await POST(req("/api/checkout", { body: body({ paymentMethod: "razorpay" }), cookie }));
    expect((await res.json()).data.payment.clientPayload.keyId).toBe("k");
    expect(setCookies(res).find((x) => x.startsWith("gf_cart="))).toBeUndefined();
  });
  it("refuses cross-origin and unknown fields", async () => {
    const { POST } = await import("@/app/api/checkout/route");
    expect((await POST(req("/api/checkout", { body: body(), cookie, origin: "http://evil.example" }))).status).toBe(403);
    expect((await POST(req("/api/checkout", { body: { ...body(), totals: { grandTotalMinor: 1 } }, cookie }))).status).toBe(400);
  });
});

describe("orders handler", () => {
  it("guest token comes from the httpOnly cookie, never from the URL", async () => {
    const { GET } = await import("@/app/api/orders/[id]/route");
    sfMock.mockResolvedValue({ id: "6b100a5bcf919cd47ccc27aa" });
    const id = "6b100a5bcf919cd47ccc27aa";
    await GET(req(`/api/orders/${id}?token=evil`, { method: "GET", origin: null, cookie: `gf_orders=${encodeURIComponent(JSON.stringify({ [id]: "cookie-token-123456" }))}` }), { params: Promise.resolve({ id }) });
    expect(sfMock).toHaveBeenCalledWith(`/orders/${id}`, { accessToken: undefined, orderToken: "cookie-token-123456" });
  });
  it("no token and no session: the backend 404 is relayed; malformed id never reaches it", async () => {
    const { GET } = await import("@/app/api/orders/[id]/route");
    const { ApiError } = await import("@/lib/api");
    sfMock.mockImplementation(async () => { throw new ApiError(404, "NOT_FOUND", "Order not found"); });
    const id = "6b100a5bcf919cd47ccc27aa";
    const j = await (await GET(req(`/api/orders/${id}`, { method: "GET", origin: null }), { params: Promise.resolve({ id }) })).json();
    expect(j.error.status).toBe(404);
    sfMock.mockClear();
    await GET(req(`/api/orders/..%2F..`, { method: "GET", origin: null }), { params: Promise.resolve({ id: "../.." }) });
    expect(sfMock).not.toHaveBeenCalled();
  });
});

describe("hardening", () => {
  it("a backend 500 never leaks its wording or details; 503 keeps the plain unavailable text", async () => {
    const { GET } = await import("@/app/api/wishlist/route");
    const { ApiError } = await import("@/lib/api");
    sfMock.mockImplementation(async () => { throw new ApiError(500, "DB_DOWN", "mongo://user:pw@host exploded", { stack: "x" }); });
    const res = await GET(req("/api/wishlist", { method: "GET", origin: null, cookie: "gf_at=at-1" }));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toMatch(/mongo|exploded|stack|DB_DOWN/);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
  it("a tampered cart cookie never reaches a backend path", async () => {
    const { GET } = await import("@/app/api/cart/route");
    sfMock.mockImplementation(async () => ({}));
    const res = await GET(req("/api/cart", { method: "GET", origin: null, cookie: "gf_cart=../auth/me; gf_cart_token=abc" }));
    expect((await res.json()).data.lines).toEqual([]);
    expect(sfMock).not.toHaveBeenCalled();
  });
  it("logout revokes on the backend with the refresh cookie and clears every cookie", async () => {
    const { POST } = await import("@/app/api/auth/logout/route");
    sfMock.mockImplementation(async () => null);
    const res = await POST(req("/api/auth/logout", { cookie: "gf_at=at-1; gf_rt=refresh-token-123456; gf_cart=6b100a5bcf919cd47ccc27f3" }));
    expect(sfMock).toHaveBeenCalledWith("/auth/logout", expect.objectContaining({ accessToken: "at-1", body: { refreshToken: "refresh-token-123456" } }));
    const c = setCookies(res).join("\n");
    for (const n of ["gf_at", "gf_rt", "gf_in", "gf_cart", "gf_cart_token"]) expect(c).toMatch(new RegExp(`${n}=;[^\\n]*Max-Age=0`));
  });
});
