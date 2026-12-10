import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const sfMock = vi.fn();
vi.mock("@/lib/api", async () => {
  class ApiError extends Error {
    constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
  }
  return { ApiError, sf: (...a: unknown[]) => sfMock(...a), sfRaw: vi.fn(), sfImage: vi.fn() };
});

const ORIGIN = "http://localhost:3100";
const OID = "6b100a5bcf919cd47ccc27f3";
const TOKEN = "tok_abcdefghijklmnopqrstuvwxyz0123";
const json = (path: string, body: unknown, cookie = "", origin: string | null = ORIGIN) =>
  new NextRequest(`${ORIGIN}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
const get = (path: string, cookie = "") => new NextRequest(`${ORIGIN}${path}`, { headers: cookie ? { cookie } : {} });
const rc = (params: Record<string, string>) => ({ params: Promise.resolve(params) });
const form = (fields: Record<string, string>, photo = true) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  if (photo) fd.set("photo", new File([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])], "p.jpg", { type: "image/jpeg" }));
  return new NextRequest(`${ORIGIN}/api/tryon`, { method: "POST", headers: { origin: ORIGIN }, body: fd });
};

beforeEach(() => sfMock.mockReset());

describe("try-on handlers", () => {
  it("creates a job: returns token/session for client storage and also sets fallback cookies", async () => {
    const { POST } = await import("@/app/api/tryon/route");
    sfMock.mockResolvedValue({ jobId: OID, token: TOKEN, status: "queued", cacheHit: false, remaining: 4, limit: 5, resetsAt: "x", sessionId: "a".repeat(32) });
    const res = await POST(form({ productId: OID, bodyPart: "ear", consent: "true" }), rc({}));
    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body.data).toMatchObject({ jobId: OID, token: TOKEN, sessionId: "a".repeat(32), remaining: 4 });
    const cookies = res.headers.getSetCookie().join("\n");
    expect(cookies).toMatch(/gf_tryon=.*HttpOnly/i);
    expect(cookies).toMatch(/gf_tryon_s=a{32}.*HttpOnly/i);
    const [path, opts] = sfMock.mock.calls[0];
    expect(path).toBe("/tryon");
    expect(opts.form.get("consent")).toBe("true");
    expect(opts.form.get("bodyPart")).toBe("ear");
  });
  it("refuses without consent, without a photo, cross-origin", async () => {
    const { POST } = await import("@/app/api/tryon/route");
    const a = await (await POST(form({ productId: OID, bodyPart: "ear" }), rc({}))).json();
    expect(a.error.code).toBe("CONSENT_REQUIRED");
    const b = await (await POST(form({ productId: OID, bodyPart: "ear", consent: "true" }, false), rc({}))).json();
    expect(b.error.code).toBe("VALIDATION_ERROR");
    const c = form({ productId: OID, bodyPart: "ear", consent: "true" });
    const x = new NextRequest(c.url, { method: "POST", headers: { origin: "https://evil.test" }, body: await c.formData() });
    expect((await POST(x, rc({}))).status).toBe(403);
    expect(sfMock).not.toHaveBeenCalled();
  });
  it("polls with the token from the cookie and hands out a same-origin result url", async () => {
    const { GET } = await import("@/app/api/tryon/[jobId]/route");
    sfMock.mockResolvedValue({ jobId: OID, status: "done", reason: null, bodyPart: "ear", resultUrl: `http://backend:4000/api/storefront/tryon/files/${TOKEN}`, remaining: 3 });
    const cookie = `gf_tryon=${encodeURIComponent(JSON.stringify({ [OID]: TOKEN }))}; gf_tryon_s=${"b".repeat(32)}`;
    const res = await GET(get(`/api/tryon/${OID}`, cookie), rc({ jobId: OID }));
    const body = await res.json();
    expect(sfMock.mock.calls[0][1]).toMatchObject({ tryonToken: TOKEN, tryonSession: "b".repeat(32) });
    expect(body.data.resultUrl).toBe(`/api/tryon/file/${TOKEN}`);
    expect(JSON.stringify(body)).not.toContain("backend");
  });
  it("polls with X-Tryon-Token and X-Tryon-Session headers even without cookies", async () => {
    const { GET } = await import("@/app/api/tryon/[jobId]/route");
    sfMock.mockResolvedValue({ jobId: OID, status: "done", reason: null, bodyPart: "ear", resultUrl: `http://backend:4000/api/storefront/tryon/files/${TOKEN}`, remaining: 3 });
    const req = new NextRequest(`${ORIGIN}/api/tryon/${OID}`, { headers: { "x-tryon-token": TOKEN, "x-tryon-session": "c".repeat(32) } });
    const res = await GET(req, rc({ jobId: OID }));
    const body = await res.json();
    expect(sfMock.mock.calls[0][1]).toMatchObject({ tryonToken: TOKEN, tryonSession: "c".repeat(32) });
    expect(body.data.resultUrl).toBe(`/api/tryon/file/${TOKEN}`);
  });
  it("a malformed job id never reaches the backend", async () => {
    const { GET } = await import("@/app/api/tryon/[jobId]/route");
    const body = await (await GET(get("/api/tryon/..%2Fx"), rc({ jobId: "../x" }))).json();
    expect(body.error.code).toBe("NOT_FOUND");
    expect(sfMock).not.toHaveBeenCalled();
  });
  it("save needs the explicit consent flag", async () => {
    const { POST } = await import("@/app/api/tryon/[jobId]/save/route");
    const res = await POST(json(`/api/tryon/${OID}/save`, { saveConsent: false }), rc({ jobId: OID }));
    expect(res.status).toBe(400);
  });
});

describe("cast sign handler", () => {
  it("returns urls on our own origin, not the backend's", async () => {
    const { POST } = await import("@/app/api/cast/sign/route");
    sfMock.mockResolvedValue({ items: [{ url: `http://backend:4000/api/storefront/cast/media/${TOKEN}`, title: "Ring", caption: "1 of 1" }], expiresAt: "z" });
    const body = await (await POST(json("/api/cast/sign", { type: "product", slug: "ring" }), rc({}))).json();
    expect(body.data.items[0].url).toBe(`http://localhost:3100/api/cast/media/${TOKEN}`);
    expect((await POST(json("/api/cast/sign", { type: "product", slug: "r", extra: 1 }), rc({}))).status).toBe(400);
  });
});

describe("home-try handlers", () => {
  const payload = { attemptId: "6f9619ff-8b86-4d11-b42d-00c04fc964ff", items: [{ variantId: OID }], slot: { date: "2026-12-05", start: "10:00" }, address: { name: "A", phone: "98765", line1: "Road", city: "Pune" }, contact: { name: "A", phone: "98765", email: "a@example.test" } };
  it("books with the attempt id as Idempotency-Key and keeps the guest token in an httpOnly cookie", async () => {
    const { POST } = await import("@/app/api/home-try/bookings/route");
    sfMock.mockResolvedValue({ id: OID, status: "requested", guestToken: TOKEN });
    const res = await POST(json("/api/home-try/bookings", payload), rc({}));
    const body = await res.json();
    expect(JSON.stringify(body)).not.toContain(TOKEN);
    expect(res.headers.getSetCookie().join("\n")).toMatch(/gf_bookings=.*HttpOnly/i);
    const [, opts] = sfMock.mock.calls[0];
    expect(opts.idempotencyKey).toBe(payload.attemptId);
    expect(opts.body.attemptId).toBeUndefined();
  });
  it("strict bodies are enforced before the backend is called", async () => {
    const { POST } = await import("@/app/api/home-try/bookings/route");
    expect((await POST(json("/api/home-try/bookings", { ...payload, items: [] }), rc({}))).status).toBe(400);
    expect((await POST(json("/api/home-try/bookings", { ...payload, hack: 1 }), rc({}))).status).toBe(400);
    expect(sfMock).not.toHaveBeenCalled();
  });
  it("reads a guest booking with the token from the cookie", async () => {
    const { GET } = await import("@/app/api/home-try/bookings/[id]/route");
    sfMock.mockResolvedValue({ id: OID });
    await GET(get(`/api/home-try/bookings/${OID}`, `gf_bookings=${encodeURIComponent(JSON.stringify({ [OID]: TOKEN }))}`), rc({ id: OID }));
    expect(sfMock.mock.calls[0][1]).toMatchObject({ bookingToken: TOKEN });
  });
});
