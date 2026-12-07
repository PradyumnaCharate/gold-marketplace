import { z } from "zod";

/**
 * Browser side of the payment gateways. The backend returns `payment.clientPayload`; what we do with it is provider specific.
 * UNVERIFIED against the real gateways (no keys here): covered by unit tests with mocked SDKs only.
 * Everything that touches the browser is injected so it can be tested.
 */
export type GatewayOutcome = { status: "success" | "dismissed" | "failed" | "redirected"; message?: string };

export const razorpayPayload = z.object({ keyId: z.string().min(1), orderId: z.string().min(1), amount: z.number().int().min(0), currency: z.string().length(3) });
export const cashfreePayload = z.object({ paymentSessionId: z.string().min(1), environment: z.string().optional() });

export interface GatewayCtx {
  shopName: string;
  email?: string;
  phone?: string;
  name?: string;
  themeColor?: string;
}

export interface RazorpayLike {
  open(): void;
  on(event: string, cb: (r: { error?: { description?: string } }) => void): void;
}
export interface CashfreeLike {
  checkout(o: { paymentSessionId: string; redirectTarget: string }): Promise<{ error?: { message?: string }; paymentDetails?: unknown; redirect?: boolean } | undefined>;
}
export interface GatewayDeps {
  loadScript(src: string): Promise<void>;
  win: { Razorpay?: new (o: Record<string, unknown>) => RazorpayLike; Cashfree?: (o: { mode: string }) => CashfreeLike };
}

export const RAZORPAY_SRC = "https://checkout.razorpay.com/v1/checkout.js";
export const CASHFREE_SRC = "https://sdk.cashfree.com/js/v3/cashfree.js";

export function razorpayOptions(p: z.infer<typeof razorpayPayload>, ctx: GatewayCtx, done: (o: GatewayOutcome) => void): Record<string, unknown> {
  return {
    key: p.keyId,
    order_id: p.orderId,
    amount: p.amount,
    currency: p.currency,
    name: ctx.shopName,
    prefill: { name: ctx.name || undefined, email: ctx.email || undefined, contact: ctx.phone || undefined },
    theme: ctx.themeColor ? { color: ctx.themeColor } : undefined,
    handler: () => done({ status: "success" }),
    modal: { ondismiss: () => done({ status: "dismissed" }) },
  };
}

export async function payWithRazorpay(raw: unknown, ctx: GatewayCtx, deps: GatewayDeps): Promise<GatewayOutcome> {
  const parsed = razorpayPayload.safeParse(raw);
  if (!parsed.success) return { status: "failed", message: "The payment could not be started." };
  await deps.loadScript(RAZORPAY_SRC);
  const Ctor = deps.win.Razorpay;
  if (!Ctor) return { status: "failed", message: "The payment window could not be loaded." };
  return new Promise<GatewayOutcome>((resolve) => {
    let settled = false;
    const done = (o: GatewayOutcome) => {
      if (!settled) {
        settled = true;
        resolve(o);
      }
    };
    const rz = new Ctor(razorpayOptions(parsed.data, ctx, done));
    rz.on("payment.failed", (r) => done({ status: "failed", message: r?.error?.description || "The payment failed." }));
    rz.open();
  });
}

export async function payWithCashfree(raw: unknown, deps: GatewayDeps): Promise<GatewayOutcome> {
  const parsed = cashfreePayload.safeParse(raw);
  if (!parsed.success) return { status: "failed", message: "The payment could not be started." };
  await deps.loadScript(CASHFREE_SRC);
  const factory = deps.win.Cashfree;
  if (!factory) return { status: "failed", message: "The payment window could not be loaded." };
  const cf = factory({ mode: parsed.data.environment === "production" ? "production" : "sandbox" });
  const r = await cf.checkout({ paymentSessionId: parsed.data.paymentSessionId, redirectTarget: "_modal" });
  if (r?.error) return { status: "failed", message: r.error.message || "The payment failed." };
  if (r?.paymentDetails) return { status: "success" };
  if (r?.redirect) return { status: "redirected" };
  return { status: "dismissed" };
}

export function runGateway(provider: string, payload: unknown, ctx: GatewayCtx, deps: GatewayDeps): Promise<GatewayOutcome> {
  if (provider === "razorpay") return payWithRazorpay(payload, ctx, deps);
  if (provider === "cashfree") return payWithCashfree(payload, deps);
  return Promise.resolve({ status: "failed", message: `${provider} is not available on this storefront yet.` });
}

/** Loads a script once, on demand. Browser only. */
export function browserDeps(): GatewayDeps {
  const win = window as unknown as GatewayDeps["win"];
  return {
    win,
    loadScript: (src) =>
      new Promise((resolve, reject) => {
        if (document.querySelector(`script[src="${src}"]`)) return resolve();
        const s = document.createElement("script");
        s.src = src;
        s.async = true;
        s.onload = () => resolve();
        s.onerror = () => reject(new Error("script"));
        document.head.appendChild(s);
      }),
  };
}
