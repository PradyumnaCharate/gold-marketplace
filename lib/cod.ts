import { formatINR } from "@/lib/money";

/** What the storefront knows about a payment method (from the backend, via /api/checkout/config). */
export interface PayMethod {
  provider: string;
  mode: string | null;
  /** customer-facing name, set by the backend for the manual (cash on delivery) method */
  label?: string;
  /** cash on delivery only: the largest order total allowed, in minor units of `currency`; null = no limit */
  maxOrderMinor?: number | null;
  currency?: string;
}

export const COD_LABEL = "Cash on delivery";

/** True when this method is cash on delivery and the order is above its limit (or in a currency the limit cannot be compared with). */
export function codBlocked(m: PayMethod, grandTotalMinor: number, cartCurrency?: string): boolean {
  if (m.provider !== "manual") return false;
  const max = m.maxOrderMinor;
  if (max === null || max === undefined) return false;
  if (m.currency && cartCurrency && m.currency !== cartCurrency) return true;
  return grandTotalMinor > max;
}

/** Friendly explanation shown under the disabled option. Never mentions support: it only points to online payment when that exists. */
export function codMessage(m: PayMethod, methods: PayMethod[]): string {
  const online = methods.some((x) => x.provider !== "manual");
  const upTo = typeof m.maxOrderMinor === "number" ? ` is available up to ${formatINR(m.maxOrderMinor)}` : " is not available for this order";
  return online ? `Cash on delivery${upTo}. Please pay online for this order.` : "This order is above the limit for cash on delivery.";
}

/** The method to pick: the current one if still allowed, else the first allowed one, else none. */
export function pickMethod(methods: PayMethod[], current: string, grandTotalMinor: number, cartCurrency?: string): string {
  const ok = (p: string) => methods.some((m) => m.provider === p && !codBlocked(m, grandTotalMinor, cartCurrency));
  if (current && ok(current)) return current;
  return methods.find((m) => !codBlocked(m, grandTotalMinor, cartCurrency))?.provider ?? "";
}
