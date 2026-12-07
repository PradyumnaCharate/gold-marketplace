export interface OrderLike {
  status: string;
  paymentStatus?: string;
  paymentMethod?: string;
  placedAt?: string | null;
  paidAt?: string | null;
  cancelledAt?: string | null;
  fulfillmentStatus?: string;
  fulfillments?: { trackingNumber?: string | null; carrier?: string | null; createdAt?: string }[];
}

export interface TimelineStep {
  key: string;
  label: string;
  state: "done" | "current" | "todo" | "bad";
  detail?: string;
  at?: string | null;
}

/** Customer-facing progress derived from the storefront order view (the backend does not expose its internal timeline). */
export function timelineFor(o: OrderLike): TimelineStep[] {
  const cancelled = o.status === "cancelled";
  const refunded = o.status === "refunded" || o.status === "partially_refunded";
  const paid = o.paymentStatus === "captured" || o.status === "paid" || o.status === "fulfilled" || o.status === "partially_fulfilled" || refunded;
  const fulfilled = o.status === "fulfilled" || o.fulfillmentStatus === "fulfilled";
  const partial = o.status === "partially_fulfilled" || o.fulfillmentStatus === "partial";
  const awaitingPayment = o.status === "pending_payment";
  const steps: TimelineStep[] = [{ key: "placed", label: "Order placed", state: "done", at: o.placedAt }];
  if (cancelled) {
    steps.push({ key: "cancelled", label: "Order cancelled", state: "bad", at: o.cancelledAt });
    return steps;
  }
  if (o.paymentMethod === "manual") {
    steps.push({ key: "payment", label: paid ? "Payment received" : "Cash on delivery", state: paid ? "done" : "current", at: o.paidAt, detail: paid ? undefined : "Pay when your order is delivered. We will contact you to confirm it." });
  } else {
    steps.push({ key: "payment", label: paid ? "Payment received" : awaitingPayment ? "Waiting for payment" : "Payment pending", state: paid ? "done" : "current", at: o.paidAt });
  }
  const shipped = fulfilled || partial;
  const track = (o.fulfillments || []).find((f) => f.trackingNumber);
  steps.push({
    key: "shipped",
    label: fulfilled ? "Dispatched" : partial ? "Partly dispatched" : "Dispatch",
    state: fulfilled ? "done" : partial ? "current" : "todo",
    detail: shipped && track ? `${track.carrier ? `${track.carrier}: ` : ""}${track.trackingNumber}` : undefined,
  });
  if (refunded) steps.push({ key: "refunded", label: o.status === "refunded" ? "Refunded" : "Partly refunded", state: "bad" });
  return steps;
}

export function statusLabel(o: OrderLike): string {
  switch (o.status) {
    case "pending_payment": return "Waiting for payment";
    case "placed": return o.paymentMethod === "manual" ? "Order received" : "Placed";
    case "paid": return "Paid";
    case "fulfilled": return "Dispatched";
    case "partially_fulfilled": return "Partly dispatched";
    case "cancelled": return "Cancelled";
    case "refunded": return "Refunded";
    case "partially_refunded": return "Partly refunded";
    default: return o.status;
  }
}
