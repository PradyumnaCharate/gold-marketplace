import { ApiError, sf } from "@/lib/api";
import { route } from "@/lib/bff";
import { bookingToken } from "@/lib/tryon-server";
import type { HomeTryBooking } from "@/lib/types";

export const dynamic = "force-dynamic";

export const GET = route({}, async ({ req, params, authed }) => {
  if (!/^[a-f\d]{24}$/i.test(params.id)) throw new ApiError(404, "NOT_FOUND", "Booking not found");
  return { data: await authed((a) => sf<HomeTryBooking>(`/home-try/bookings/${params.id}`, { accessToken: a, bookingToken: bookingToken(req, params.id) }), false) };
});
