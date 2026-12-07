import { z } from "zod";
import { NextResponse } from "next/server";
import { sf, sfRaw } from "@/lib/api";
import { route } from "@/lib/bff";
import { rememberBooking } from "@/lib/tryon-server";
import type { HomeTryBooking } from "@/lib/types";

export const dynamic = "force-dynamic";

const s = (max: number) => z.string().trim().max(max);
const body = z
  .object({
    attemptId: z.string().uuid(),
    items: z.array(z.object({ variantId: z.string().regex(/^[a-f\d]{24}$/i) }).strict()).min(1).max(10),
    slot: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).strict(),
    address: z
      .object({ name: s(120).min(1, "Enter the name."), phone: s(40).min(5, "Enter a phone number."), line1: s(200).min(1, "Enter the address."), line2: s(200).optional(), city: s(100).min(1, "Choose the city."), postalCode: s(20).optional(), landmark: s(200).optional() })
      .strict(),
    contact: z.object({ name: s(120).optional(), phone: s(40).optional(), email: s(200).optional() }).strict().optional(),
    notes: s(1000).optional(),
  })
  .strict();

/** Book a home visit. A guest's booking token (returned once) goes into an httpOnly cookie, never to the page. */
export const POST = route({ body }, async ({ req, body: b, authed }) => {
  const { attemptId, ...payload } = b;
  const r = await authed((a) => sf<HomeTryBooking & { guestToken?: string }>("/home-try/bookings", { method: "POST", body: payload, accessToken: a, idempotencyKey: attemptId }), false);
  const { guestToken, ...booking } = r;
  return { data: booking, status: 201, cookies: guestToken ? (res: NextResponse) => rememberBooking(req, res, booking.id, guestToken) : undefined };
});

export const GET = route({}, async ({ req, authed }) => {
  const page = Math.min(500, Math.max(1, Number(req.nextUrl.searchParams.get("page")) || 1));
  const r = await authed((a) => sfRaw<HomeTryBooking[]>("/home-try/bookings", { accessToken: a, query: { page, pageSize: 10 } }));
  return { data: { items: r.data, meta: r.meta } };
});
