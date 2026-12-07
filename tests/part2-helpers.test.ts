import { describe, expect, it, vi } from "vitest";
import { originAllowed, safeNext } from "@/lib/security";
import { createRefreshGate } from "@/lib/refresh-gate";
import { addOrderToken, parseOrderTokens } from "@/lib/orders-cookie";
import { statusLabel, timelineFor } from "@/lib/order-status";
import { describeCheckoutError } from "@/lib/checkout-errors";
import { checkoutSchema, registerSchema, resetSchema } from "@/lib/schemas";
import { payWithCashfree, payWithRazorpay, razorpayOptions, runGateway, type GatewayDeps } from "@/lib/gateways";
import { fieldErrors } from "@/lib/client";

const OID = "6b100a5bcf919cd47ccc27f3";

describe("csrf origin check", () => {
  const allowed = ["http://localhost:3101"];
  it("accepts our origin only", () => {
    expect(originAllowed({ origin: "http://localhost:3101" }, allowed)).toBe(true);
    expect(originAllowed({ origin: "http://evil.example" }, allowed)).toBe(false);
    expect(originAllowed({ origin: "null" }, allowed)).toBe(false);
    expect(originAllowed({ origin: "http://localhost:3101.evil.example" }, allowed)).toBe(false);
  });
  it("without Origin needs an explicit same-origin Fetch-Metadata", () => {
    expect(originAllowed({}, allowed)).toBe(false);
    expect(originAllowed({ secFetchSite: "cross-site" }, allowed)).toBe(false);
    expect(originAllowed({ secFetchSite: "same-origin" }, allowed)).toBe(true);
  });
});

describe("safeNext", () => {
  it("only same-site relative paths", () => {
    expect(safeNext("/checkout")).toBe("/checkout");
    expect(safeNext("/p/ring?x=1")).toBe("/p/ring?x=1");
    for (const bad of ["//evil.example", "https://evil.example", "/\\evil", "javascript:alert(1)", "/api/auth/logout", "", null, undefined, "/a\nb", "/\t/evil.example", "/\r/evil.example", "/a\\b", "/\u0000x"]) expect(safeNext(bad as string)).toBe("/account");
    expect(safeNext("x", "/")).toBe("/");
  });
});

describe("refresh gate (single-use refresh tokens)", () => {
  it("shares one refresh between concurrent requests", async () => {
    const fn = vi.fn(async (rt: string) => ({ access: "a2", refresh: `${rt}-next` }));
    const gate = createRefreshGate(fn);
    const [a, b, c] = await Promise.all([gate("r1"), gate("r1"), gate("r1")]);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    expect(b).toEqual(c);
  });
  it("serves requests that raced the cookie update from a short grace window, then stops", async () => {
    let t = 0;
    const fn = vi.fn(async () => ({ n: 1 }));
    const gate = createRefreshGate(fn, { graceMs: 1000, now: () => t });
    await gate("r1");
    t = 500;
    await gate("r1");
    expect(fn).toHaveBeenCalledTimes(1);
    t = 2000;
    await gate("r1");
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it("reset() forgets the grace cache so a revoked session gets nothing cached", async () => {
    const fn = vi.fn(async () => ({ n: 1 }));
    const gate = createRefreshGate(fn);
    await gate("r1");
    gate.reset();
    await gate("r1");
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it("reuse / invalid (null) is shared while in flight but never cached; errors propagate", async () => {
    const fn = vi.fn(async () => null);
    const gate = createRefreshGate(fn);
    expect(await Promise.all([gate("x"), gate("x")])).toEqual([null, null]);
    expect(fn).toHaveBeenCalledTimes(1);
    await gate("x");
    expect(fn).toHaveBeenCalledTimes(2);
    const boom = createRefreshGate(async () => { throw new Error("down"); });
    await expect(boom("y")).rejects.toThrow("down");
    await expect(boom("y")).rejects.toThrow("down");
  });
});

describe("guest order token cookie", () => {
  it("keeps a bounded id -> token map and ignores junk", () => {
    let raw: string | undefined;
    for (let i = 0; i < 12; i++) raw = addOrderToken(raw, (OID.slice(0, 22) + String(10 + i)), `token-${i}-abcdefghij`);
    const m = parseOrderTokens(raw);
    expect(Object.keys(m).length).toBe(8);
    expect(Object.values(m).at(-1)).toBe("token-11-abcdefghij");
    expect(parseOrderTokens("not json")).toEqual({});
    expect(parseOrderTokens('["x"]')).toEqual({});
    expect(parseOrderTokens(JSON.stringify({ "../etc": "tokentokentoken", [OID]: "short" }))).toEqual({});
    expect(parseOrderTokens(JSON.stringify({ [OID]: "ok-token-1234567" }))).toEqual({ [OID]: "ok-token-1234567" });
  });
});

describe("order timeline", () => {
  it("manual order awaiting confirmation", () => {
    const s = timelineFor({ status: "placed", paymentMethod: "manual", paymentStatus: "unpaid", placedAt: "2026-01-01" });
    expect(s.map((x) => [x.key, x.state])).toEqual([["placed", "done"], ["payment", "current"], ["shipped", "todo"]]);
    expect(statusLabel({ status: "placed", paymentMethod: "manual" })).toBe("Order received");
    expect(s[1].label).toBe("Cash on delivery");
  });
  it("paid then dispatched with tracking", () => {
    const s = timelineFor({ status: "fulfilled", paymentMethod: "razorpay", paymentStatus: "captured", fulfillments: [{ carrier: "Blue", trackingNumber: "T1" }] });
    expect(s.find((x) => x.key === "payment")?.state).toBe("done");
    expect(s.find((x) => x.key === "shipped")).toMatchObject({ state: "done", detail: "Blue: T1" });
  });
  it("cancelled and refunded", () => {
    expect(timelineFor({ status: "cancelled" }).at(-1)).toMatchObject({ key: "cancelled", state: "bad" });
    expect(timelineFor({ status: "refunded", paymentStatus: "refunded" }).at(-1)).toMatchObject({ key: "refunded" });
    expect(statusLabel({ status: "pending_payment" })).toBe("Waiting for payment");
  });
});

describe("checkout error messages", () => {
  const lines = [{ variantId: OID, title: "Classic Gold Ring" }];
  it("out of stock names the item and the stock left", () => {
    const d = describeCheckoutError({ code: "OUT_OF_STOCK", message: "Not enough stock", details: [{ variantId: OID, requested: 4, available: 1 }] }, lines);
    expect(d.message).toBe("Classic Gold Ring: only 1 left in stock (you asked for 4).");
    expect(d.reviewCart).toBe(true);
    expect(describeCheckoutError({ code: "OUT_OF_STOCK", message: "x", details: [{ variantId: OID, available: 0 }] }, lines).message).toBe("Classic Gold Ring is sold out.");
  });
  it("delivery area goes to the city field with the API wording", () => {
    expect(describeCheckoutError({ code: "DELIVERY_AREA", message: "We currently deliver only in Pune." })).toEqual({ message: "We currently deliver only in Pune.", field: "city" });
    expect(describeCheckoutError({ code: "CITY_REQUIRED", message: "Enter your city" }).field).toBe("city");
  });
  it("price changed, network (keeps the attempt), in progress, validation, rate limit", () => {
    expect(describeCheckoutError({ code: "PRICE_CHANGED", message: "moved" }).priceChanged).toBe(true);
    expect(describeCheckoutError({ code: "NETWORK", message: "" }).keepAttempt).toBe(true);
    expect(describeCheckoutError({ code: "IDEMPOTENCY_IN_PROGRESS", message: "" }).keepAttempt).toBe(true);
    expect(describeCheckoutError({ code: "VALIDATION_ERROR", message: "x", details: [{ message: "Required" }] }).message).toContain("Required");
    expect(describeCheckoutError({ code: "RATE_LIMITED", message: "Too many requests" }).message).toBe("Too many requests");
    expect(describeCheckoutError({ code: "WEIRD", message: "Plain words" }).message).toBe("Plain words");
    expect(describeCheckoutError({ code: "WEIRD", message: "Plain words" }).keepAttempt).toBeUndefined();
  });
});

describe("schemas", () => {
  it("checkout body is strict and needs an attempt id", () => {
    const base = { attemptId: crypto.randomUUID(), shippingAddress: { line1: "1 Road", city: "Pune" }, paymentMethod: "manual" };
    expect(checkoutSchema.safeParse(base).success).toBe(true);
    expect(checkoutSchema.safeParse({ ...base, attemptId: "nope" }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...base, totals: 1 }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...base, paymentMethod: "bitcoin" }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...base, shippingAddress: { line1: "1", city: "Pune", country: "US" } }).success).toBe(false);
  });
  it("register and reset", () => {
    expect(registerSchema.safeParse({ email: "A@B.CO ", name: "Z", password: "1234567890" }).data?.email).toBe("a@b.co");
    expect(registerSchema.safeParse({ email: "a@b.co", name: "Z", password: "short" }).success).toBe(false);
    expect(resetSchema.safeParse({ email: "a@b.co", otp: "12345", newPassword: "1234567890" }).success).toBe(false);
  });
  it("field errors from backend details", () => {
    expect(fieldErrors([{ path: "shippingAddress.line1", message: "Required" }, { nope: 1 }])).toEqual({ line1: "Required" });
    expect(fieldErrors(undefined)).toEqual({});
  });
});

describe("payment gateways (mocked SDKs; UNVERIFIED against the real gateways)", () => {
  const ctx = { shopName: "Gold Demo", email: "a@b.co", phone: "9", name: "A", themeColor: "#123B34" };
  it("razorpay options carry the order id and amount from the backend payload", () => {
    const o = razorpayOptions({ keyId: "rzp_test_x", orderId: "order_1", amount: 12345, currency: "INR" }, ctx, () => {}) as Record<string, unknown>;
    expect(o).toMatchObject({ key: "rzp_test_x", order_id: "order_1", amount: 12345, currency: "INR", name: "Gold Demo", prefill: { email: "a@b.co", contact: "9", name: "A" } });
  });
  function rzDeps(behaviour: "pay" | "dismiss" | "fail") {
    const loadScript = vi.fn(async () => {});
    class Rz {
      handlers: Record<string, (r: { error?: { description?: string } }) => void> = {};
      constructor(public o: { handler: () => void; modal: { ondismiss: () => void } }) {}
      on(e: string, cb: (r: { error?: { description?: string } }) => void) { this.handlers[e] = cb; }
      open() {
        if (behaviour === "pay") this.o.handler();
        else if (behaviour === "dismiss") this.o.modal.ondismiss();
        else this.handlers["payment.failed"]({ error: { description: "Card declined" } });
      }
    }
    return { loadScript, win: { Razorpay: Rz as unknown as GatewayDeps["win"]["Razorpay"] } } as GatewayDeps & { loadScript: ReturnType<typeof vi.fn> };
  }
  const payload = { keyId: "k", orderId: "o", amount: 100, currency: "INR" };
  it("razorpay success, dismissed, failed", async () => {
    const d1 = rzDeps("pay");
    expect(await payWithRazorpay(payload, ctx, d1)).toEqual({ status: "success" });
    expect(d1.loadScript).toHaveBeenCalledWith("https://checkout.razorpay.com/v1/checkout.js");
    expect((await payWithRazorpay(payload, ctx, rzDeps("dismiss"))).status).toBe("dismissed");
    expect(await payWithRazorpay(payload, ctx, rzDeps("fail"))).toEqual({ status: "failed", message: "Card declined" });
  });
  it("rejects a malformed payload without loading anything", async () => {
    const d = rzDeps("pay");
    expect((await payWithRazorpay({ orderId: "o" }, ctx, d)).status).toBe("failed");
    expect(d.loadScript).not.toHaveBeenCalled();
    expect((await payWithCashfree({}, d)).status).toBe("failed");
  });
  it("cashfree modes and results", async () => {
    const checkout = vi.fn(async () => ({ paymentDetails: { x: 1 } }));
    const factory = vi.fn(() => ({ checkout }));
    const deps = { loadScript: vi.fn(async () => {}), win: { Cashfree: factory } } as unknown as GatewayDeps;
    expect(await payWithCashfree({ paymentSessionId: "s1", environment: "production" }, deps)).toEqual({ status: "success" });
    expect(factory).toHaveBeenCalledWith({ mode: "production" });
    expect(checkout).toHaveBeenCalledWith({ paymentSessionId: "s1", redirectTarget: "_modal" });
    await payWithCashfree({ paymentSessionId: "s1" }, deps);
    expect(factory).toHaveBeenLastCalledWith({ mode: "sandbox" });
    checkout.mockResolvedValueOnce({ error: { message: "bad session" } } as never);
    expect(await payWithCashfree({ paymentSessionId: "s1" }, deps)).toEqual({ status: "failed", message: "bad session" });
    checkout.mockResolvedValueOnce({ redirect: true } as never);
    expect((await payWithCashfree({ paymentSessionId: "s1" }, deps)).status).toBe("redirected");
  });
  it("runGateway routes by provider and refuses unknown ones", async () => {
    expect((await runGateway("stripe", {}, ctx, rzDeps("pay"))).status).toBe("failed");
    expect((await runGateway("razorpay", payload, ctx, rzDeps("pay"))).status).toBe("success");
  });
});
