import { z } from "zod";
import { ApiError, sf } from "@/lib/api";
import { route } from "@/lib/bff";
import { bookingToken } from "@/lib/tryon-server";
import type { HomeTryBooking } from "@/lib/types";

export const dynamic = "force-dynamic";

export const POST = route({ body: z.object({ reason: z.string().trim().max(500).optional() }).strict() }, async ({ req, params, body, authed }) => {
  if (!/^[a-f\d]{24}$/i.test(params.id)) throw new ApiError(404, "NOT_FOUND", "Booking not found");
  return { data: await authed((a) => sf<HomeTryBooking>(`/home-try/bookings/${params.id}/cancel`, { method: "POST", body, accessToken: a, bookingToken: bookingToken(req, params.id) }), false) };
});
