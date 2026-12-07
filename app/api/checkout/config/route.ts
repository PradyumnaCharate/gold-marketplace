import { route } from "@/lib/bff";
import { sf } from "@/lib/api";
import type { PayMethod } from "@/lib/cod";

export const dynamic = "force-dynamic";

/** Payment methods the backend reports as usable (granted, configured, enabled). Only the provider and mode leave the server. */
export const GET = route({}, async () => {
  const list = await sf<PayMethod[]>("/payment-methods");
  return {
    data: {
      paymentMethods: list.map((p) => ({
        provider: p.provider,
        mode: p.mode,
        ...(p.label ? { label: p.label } : {}),
        ...(p.provider === "manual" ? { maxOrderMinor: p.maxOrderMinor ?? null, currency: p.currency } : {}),
      })),
    },
  };
});
