import { formatINR } from "./money";

/** Turns a checkout refusal into words for the shopper (pure, unit tested). Messages from the API are kept when they are already clear. */
export interface Failure {
  code: string;
  message: string;
  status?: number;
  details?: unknown;
}
export interface Described {
  message: string;
  field?: "city";
  /** keep the same attempt id: the outcome is unknown, so a retry must not create a second order */
  keepAttempt?: boolean;
  priceChanged?: boolean;
  reviewCart?: boolean;
}

const money = (n: number) => String(n);

export function describeCheckoutError(e: Failure, lines: { variantId: string; title: string }[] = []): Described {
  switch (e.code) {
    case "OUT_OF_STOCK": {
      const d = Array.isArray(e.details) ? (e.details as { variantId?: string; requested?: number; available?: number | null }[]) : [];
      const parts = d.map((x) => {
        const title = lines.find((l) => l.variantId === x.variantId)?.title || "An item";
        if (!x.available) return `${title} is sold out.`;
        return `${title}: only ${money(x.available)} left in stock${x.requested ? ` (you asked for ${x.requested})` : ""}.`;
      });
      return { message: parts.length ? parts.join(" ") : e.message || "Some items are out of stock.", reviewCart: true };
    }
    case "CART_INVALID":
      return { message: "Some items in your cart are no longer available. Please review your cart.", reviewCart: true };
    case "CART_EMPTY":
    case "EMPTY_CART":
      return { message: "Your cart is empty.", reviewCart: true };
    case "DELIVERY_AREA":
    case "CITY_REQUIRED":
      return { message: e.message, field: "city" };
    case "PRICE_CHANGED":
      return { message: e.message, priceChanged: true };
    case "PRICE_UNAVAILABLE":
      return { message: "A piece in your cart has no price right now. Please review your cart.", reviewCart: true };
    case "SHIPPING_METHOD_REQUIRED":
      return { message: "Choose a delivery method." };
    case "MIN_ORDER_NOT_MET":
      return { message: "Your order is below the shop’s minimum order value." };
    case "COD_LIMIT": {
      const d = (e.details ?? {}) as { maxOrderMinor?: number; onlineAvailable?: boolean };
      const upTo = typeof d.maxOrderMinor === "number" ? ` is available up to ${formatINR(d.maxOrderMinor)}` : " is not available for this order";
      return { message: d.onlineAvailable === false ? "This order is above the limit for cash on delivery." : `Cash on delivery${upTo}. Please pay online for this order.`, reviewCart: false };
    }
    case "LOGIN_REQUIRED":
      return { message: "Please log in to place your order." };
    case "GATEWAY_NOT_ENABLED":
      return { message: "That payment method is not available right now. Choose another." };
    case "VALIDATION_ERROR": {
      const d = Array.isArray(e.details) ? (e.details as { message?: string }[])[0] : undefined;
      return { message: d?.message ? `Please check your details: ${d.message}` : "Please check the details you entered." };
    }
    case "IDEMPOTENCY_IN_PROGRESS":
      return { message: "Your order is still being placed. Please wait a moment.", keepAttempt: true };
    case "NETWORK":
    case "UNAVAILABLE":
      return { message: "We could not confirm whether your order was placed. Check your connection and press Place order again: we will not create a duplicate.", keepAttempt: true };
    case "RATE_LIMITED":
      return { message: e.message || "Too many requests. Please wait a moment and try again." };
    default:
      return { message: e.message || "We could not place your order. Please try again." };
  }
}
