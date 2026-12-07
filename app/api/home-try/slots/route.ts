import { sf } from "@/lib/api";
import { route } from "@/lib/bff";
import type { HomeTrySlotDay } from "@/lib/types";

export const dynamic = "force-dynamic";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Bookable days and windows (seats left change with every booking: never cached). */
export const GET = route({}, async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const from = sp.get("from");
  const to = sp.get("to");
  const r = await sf<{ timezone: string; today: string; days: HomeTrySlotDay[] }>("/home-try/slots", { query: { from: from && DATE.test(from) ? from : undefined, to: to && DATE.test(to) ? to : undefined } });
  return { data: r };
});
