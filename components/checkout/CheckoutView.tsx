"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useAuth } from "@/lib/auth-store";
import { bff } from "@/lib/client";
import { describeCheckoutError } from "@/lib/checkout-errors";
import { useFlags } from "@/lib/flags";
import { browserDeps, runGateway } from "@/lib/gateways";
import { COD_LABEL, codBlocked, codMessage, pickMethod, type PayMethod } from "@/lib/cod";
import { formatINR } from "@/lib/money";
import { email as emailField } from "@/lib/schemas";
import { useStore } from "@/lib/store";
import type { Address, Cart } from "@/lib/types";
import { LoginLink } from "../auth/LoginLink";
import { FormMessage, TextField } from "../forms";
import { BLUR, RingIcon } from "../ProductImage";
import { Breakdown } from "../ProductBuy";

interface Quote {
  methodId: string;
  name: string;
  amountMinor: number;
  minDeliveryDays?: number;
  maxDeliveryDays?: number;
}
const PAY_LABEL: Record<string, string> = {
  manual: COD_LABEL,
  razorpay: "Pay online (Razorpay: UPI, cards, netbanking)",
  cashfree: "Pay online (Cashfree: UPI, cards, netbanking)",
  stripe: "Pay by card (Stripe)",
  paypal: "PayPal",
};

const phone = z.string().trim().min(1, "Enter a phone number.").regex(/^\+?[\d\s-]{7,15}$/, "Enter a valid phone number.");
const makeSchema = (guest: boolean) =>
  z.object({
    email: guest ? emailField : z.string().optional(),
    name: z.string().trim().min(1, "Enter the recipient’s name.").max(120),
    phone,
    line1: z.string().trim().min(1, "Enter the delivery address.").max(200),
    line2: z.string().trim().max(200).optional(),
    city: z.string().trim().min(1, "Enter your city.").max(100),
    region: z.string().trim().max(100).optional(),
    postalCode: z.string().trim().regex(/^\d{6}$/, "Enter a 6-digit PIN code."),
    note: z.string().trim().max(1000).optional(),
  });
type Values = z.input<ReturnType<typeof makeSchema>>;

const days = (q: Quote) => (q.minDeliveryDays ? ` · ${q.minDeliveryDays}${q.maxDeliveryDays && q.maxDeliveryDays !== q.minDeliveryDays ? `–${q.maxDeliveryDays}` : ""} days` : "");

export function CheckoutView({ defaultCity }: { defaultCity: string }) {
  const flags = useFlags();
  const router = useRouter();
  const customer = useAuth((s) => s.customer);
  const authChecked = useAuth((s) => s.loaded);
  const authLoaded = !flags.accounts || authChecked; // without accounts nothing ever checks a session
  const storeCart = useStore((s) => s.cart);
  const storeLoaded = useStore((s) => s.loaded);
  const refresh = useStore((s) => s.refresh);

  const guest = !customer;
  const schema = useMemo(() => makeSchema(guest), [guest]);
  const { register, handleSubmit, formState, setError, clearErrors, getValues, setValue, setFocus } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", name: "", phone: "", line1: "", line2: "", city: defaultCity, region: "", postalCode: "", note: "" },
  });

  const [priced, setPriced] = useState<Cart | null>(null);
  const pricedRef = useRef<Cart | null>(null); // the newest backend cart, readable inside an async submit
  const applyPriced = useCallback((c: Cart | null) => {
    pricedRef.current = c;
    setPriced(c);
  }, []);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [shippingRequired, setShippingRequired] = useState(true);
  const [verified, setVerified] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [methodId, setMethodId] = useState<string>("");
  const [methods, setMethods] = useState<PayMethod[] | null>(null);
  const [pay, setPay] = useState("");
  const [saved, setSaved] = useState<Address[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ message: string; reviewCart?: boolean } | null>(null);
  const [coupon, setCoupon] = useState("");
  const [couponMsg, setCouponMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const attempt = useRef<string | null>(null);
  const busyRef = useRef(false);
  const summary = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const seq = useRef(0);

  // ---- data loads
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    bff<{ paymentMethods: PayMethod[] }>("/api/checkout/config").then((r) => {
      const list = r.ok ? r.data.paymentMethods : [];
      setMethods(list);
      setPay((cur) => cur || list[0]?.provider || "");
    });
  }, []);
  useEffect(() => {
    if (!customer) return;
    setValue("name", customer.name || "");
    setValue("phone", customer.phone || "");
    bff<Address[]>("/api/account/addresses").then((r) => {
      if (!r.ok) return;
      setSaved(r.data);
      const d = r.data.find((a) => a.isDefaultShipping) || r.data[0];
      if (d) applyAddress(d);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer]);

  const price = useCallback(async (city: string, method?: string) => {
    const q = new URLSearchParams({ city });
    if (method) q.set("method", method);
    const r = await bff<Cart>(`/api/cart?${q}`);
    if (r.ok) applyPriced(r.data);
  }, [applyPriced]);

  const checkCity = useCallback(
    async (raw: string): Promise<boolean> => {
      const city = raw.trim();
      if (!city) return false;
      const mine = ++seq.current; // only the newest check may update the screen
      setChecking(true);
      const r = await bff<{ required: boolean; quotes: Quote[] }>("/api/cart/delivery", { method: "POST", body: { city } });
      if (mine !== seq.current) return false;
      setChecking(false);
      if (!r.ok) {
        setQuotes([]);
        setVerified(null);
        setMethodId("");
        setError("city", { type: "server", message: r.error.message });
        void price("", undefined);
        return false;
      }
      clearErrors("city");
      setQuotes(r.data.quotes);
      setShippingRequired(r.data.required);
      const keep = r.data.quotes.find((q) => q.methodId === methodId)?.methodId || r.data.quotes[0]?.methodId || "";
      setMethodId(keep);
      setVerified(city);
      await price(city, keep || undefined);
      return mine === seq.current;
    },
    [clearErrors, methodId, price, setError],
  );

  useEffect(() => {
    if (started.current || !storeLoaded || !storeCart?.lines.length) return;
    started.current = true;
    if (defaultCity) void checkCity(defaultCity);
    else void price("", undefined);
  }, [storeLoaded, storeCart, defaultCity, checkCity, price]);

  function applyAddress(a: Address) {
    setValue("name", a.name || getValues("name") || "");
    setValue("phone", a.phone || getValues("phone") || "");
    setValue("line1", a.line1);
    setValue("line2", a.line2 || "");
    setValue("city", a.city || "");
    setValue("region", a.region || "");
    setValue("postalCode", a.postalCode || "");
    if (a.city) void checkCity(a.city);
  }

  const view = priced ?? storeCart;
  const lines = view?.lines ?? [];
  const grandMinor = view?.grandTotalMinor ?? 0;
  // cash on delivery has a per-shop limit: when the total (shipping included) goes above it, move to an online method
  useEffect(() => {
    if (!methods) return;
    setPay((cur) => (pickMethod(methods, cur, grandMinor, view?.currency) === cur ? cur : pickMethod(methods, cur, grandMinor, view?.currency)));
  }, [methods, grandMinor, view?.currency]);

  async function applyCoupon() {
    setCouponMsg(null);
    const r = await bff<Cart>("/api/cart/coupon", { method: "POST", body: { code: coupon, city: verified || undefined } });
    if (r.ok) {
      applyPriced(r.data);
      setCouponMsg(r.data.discount ? { ok: true, text: `Coupon applied: ${r.data.discount.title || r.data.discount.code}.` } : { ok: false, text: "That code does not apply to this order." });
    } else setCouponMsg({ ok: false, text: r.error.message });
  }
  async function removeCoupon() {
    const r = await bff<Cart>(`/api/cart/coupon${verified ? `?city=${encodeURIComponent(verified)}` : ""}`, { method: "DELETE" });
    if (r.ok) {
      applyPriced(r.data);
      setCoupon("");
      setCouponMsg(null);
    }
  }

  function fail(msg: string, reviewCart?: boolean) {
    setProblem({ message: msg, reviewCart });
  }
  // the message region is hidden while empty, so focus it once it has content
  useEffect(() => {
    if (problem) summary.current?.focus();
  }, [problem]);

  async function place(v: Values) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const city = v.city.trim();
      if (verified !== city && !(await checkCity(city))) {
        setFocus("city");
        return;
      }
      if (shippingRequired && quotes.length && !methodId) return fail("Choose a delivery method.");
      const chosen = methods?.find((m) => m.provider === pay);
      if (chosen && codBlocked(chosen, grandMinor, view?.currency)) return fail(codMessage(chosen, methods ?? []));
      if (!pay) return fail("Choose a payment method.");
      if (!attempt.current) attempt.current = crypto.randomUUID();
      const r = await bff<{ orderId: string; payment: { provider: string; clientPayload: unknown } }>("/api/checkout", {
        method: "POST",
        body: {
          attemptId: attempt.current,
          ...(guest ? { email: v.email } : {}),
          name: v.name,
          phone: v.phone,
          shippingAddress: { name: v.name, phone: v.phone, line1: v.line1, line2: v.line2 || undefined, city, region: v.region || undefined, postalCode: v.postalCode },
          ...(methodId ? { shippingMethodId: methodId } : {}),
          paymentMethod: pay,
          ...(v.note ? { note: v.note } : {}),
          ...((pricedRef.current ?? view) ? { expectedTotalMinor: (pricedRef.current ?? view)!.grandTotalMinor } : {}),
        },
      });
      if (!r.ok) {
        const d = describeCheckoutError(r.error, lines.map((l) => ({ variantId: l.variantId, title: l.title })));
        if (!d.keepAttempt) attempt.current = null; // a definitive answer: the next try is a new attempt
        if (d.priceChanged) {
          const c = (r.error.details as { cart?: Cart } | undefined)?.cart;
          if (c) applyPriced(c);
        }
        if (d.field) setError(d.field, { type: "server", message: d.message });
        if (d.field) setFocus(d.field);
        else fail(d.message, d.reviewCart);
        if (d.reviewCart) void refresh();
        return;
      }
      const { orderId, payment } = r.data;
      if (payment.provider === "manual") {
        await refresh();
        router.push(`/orders/${orderId}`);
        return;
      }
      try {
        const out = await runGateway(payment.provider, payment.clientPayload, { shopName: flags.shopName, email: v.email || customer?.email, phone: v.phone, name: v.name, themeColor: flags.themeColor }, browserDeps());
        if (out.status === "success") {
          await bff("/api/checkout/complete", { method: "POST" });
          await refresh();
        }
      } catch {
        // the order page offers "Pay now" again
      }
      router.push(`/orders/${orderId}`);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  // ---- gates
  if (!storeLoaded || !authLoaded) return <div className="sk" aria-busy="true" aria-label="Loading checkout" style={{ minHeight: 1300, borderRadius: 12 }} />;
  if (!storeCart || storeCart.lines.length === 0)
    return (
      <div className="empty">
        <h2 style={{ marginBottom: 10, color: "var(--ink)" }}>Your cart is empty</h2>
        <p>Add a few pieces before checking out.</p>
        <Link className="btn" href="/shop" style={{ marginTop: 18 }}>
          Browse jewellery
        </Link>
      </div>
    );
  if (guest && !flags.guestCheckout) {
    return flags.accounts ? (
      <div className="empty">
        <h2 style={{ marginBottom: 10, color: "var(--ink)" }}>Log in to check out</h2>
        <p>This shop asks you to sign in before placing an order. Your cart is saved and will come with you.</p>
        <div className="row" style={{ justifyContent: "center", marginTop: 18 }}>
          <LoginLink className="btn" next="/checkout">Log in</LoginLink>
          <LoginLink className="btn alt" view="register" next="/checkout">Create an account</LoginLink>
        </div>
      </div>
    ) : (
      <div className="empty">
        <h2 style={{ marginBottom: 10, color: "var(--ink)" }}>Checkout is not available</h2>
        <p>This shop is not taking online orders right now.</p>
      </div>
    );
  }

  const t = view!;
  const err = formState.errors;
  return (
    <div className="cart co">
      <form onSubmit={handleSubmit(place)} noValidate aria-label="Checkout" className="form">
        <div ref={summary} tabIndex={-1} role="alert" aria-live="assertive" className="problem">
          {problem && (
            <p className="msg err">
              {problem.message} {problem.reviewCart && <Link href="/cart">Review your cart</Link>}
            </p>
          )}
        </div>

        <fieldset className="box">
          <legend>Contact</legend>
          {guest ? (
            <>
              <TextField idPrefix="co" label="Email" type="email" autoComplete="email" inputMode="email" hint="We send your order confirmation here." reg={register("email")} error={err.email} />
              {flags.accounts && (
                <p className="note">
                  Have an account? <LoginLink next="/checkout">Log in</LoginLink>
                </p>
              )}
            </>
          ) : (
            <p className="mut">Ordering as <b>{customer?.email}</b></p>
          )}
          <TextField idPrefix="co" label="Full name" autoComplete="name" reg={register("name")} error={err.name} />
          <TextField idPrefix="co" label="Phone" type="tel" autoComplete="tel" inputMode="tel" hint="For delivery updates." reg={register("phone")} error={err.phone} />
        </fieldset>

        <fieldset className="box">
          <legend>Delivery address</legend>
          {saved.length > 0 && (
            <div className="field">
              <label htmlFor="co-saved">Use a saved address</label>
              <select id="co-saved" defaultValue="" onChange={(e) => { const a = saved.find((x) => x.id === e.target.value); if (a) applyAddress(a); }}>
                <option value="">Choose…</option>
                {saved.map((a) => (
                  <option key={a.id} value={a.id}>
                    {[a.line1, a.city].filter(Boolean).join(", ")}
                  </option>
                ))}
              </select>
            </div>
          )}
          <TextField idPrefix="co" label="Address" autoComplete="address-line1" reg={register("line1")} error={err.line1} />
          <TextField idPrefix="co" label="Apartment, landmark" autoComplete="address-line2" optional reg={register("line2")} error={err.line2} />
          <div className="two">
            <div className="field">
              <label htmlFor="co-city">City</label>
              <input
                id="co-city"
                type="text"
                autoComplete="address-level2"
                aria-invalid={err.city ? true : undefined}
                aria-describedby={`co-city-status${err.city ? " co-city-err" : ""}`}
                {...register("city", {
                  onBlur: (e) => {
                    const c = String(e.target.value).trim();
                    if (c && c !== verified) void checkCity(c);
                  },
                })}
              />
              <small id="co-city-status" className="hint" role="status" aria-live="polite">
                {checking ? "Checking delivery…" : verified && !err.city ? `We deliver to ${verified}.` : "We deliver within the city areas listed at the cart."}
              </small>
              {err.city && (
                <p id="co-city-err" className="msg err" role="alert">
                  {String(err.city.message)}
                </p>
              )}
            </div>
            <TextField idPrefix="co" label="PIN code" autoComplete="postal-code" inputMode="numeric" maxLength={6} reg={register("postalCode")} error={err.postalCode} />
          </div>
          <TextField idPrefix="co" label="State" autoComplete="address-level1" optional reg={register("region")} error={err.region} />
          <p className="mut">Country: India</p>
        </fieldset>

        <fieldset className="box">
          <legend>Delivery method</legend>
          {!verified ? (
            <p className="mut">Enter a city we deliver to, to see the delivery options.</p>
          ) : quotes.length === 0 ? (
            <p className="mut">{shippingRequired ? "No delivery option is available for this address." : "Nothing in this order needs shipping."}</p>
          ) : (
            quotes.map((q) => (
              <label key={q.methodId} className="opt">
                <input
                  type="radio"
                  name="shippingMethod"
                  value={q.methodId}
                  checked={methodId === q.methodId}
                  onChange={() => {
                    setMethodId(q.methodId);
                    void price(verified, q.methodId);
                  }}
                />
                <span>
                  <b>{q.name}</b> · {q.amountMinor === 0 ? "Free" : formatINR(q.amountMinor)}
                  {days(q)}
                </span>
              </label>
            ))
          )}
        </fieldset>

        <fieldset className="box">
          <legend>Payment</legend>
          {methods === null ? (
            <p className="mut">Loading payment options…</p>
          ) : methods.length === 0 ? (
            <p className="msg err">No payment method is available right now. Please contact the shop.</p>
          ) : (
            methods.map((m) => {
              const blocked = codBlocked(m, grandMinor, view?.currency);
              return (
                <div key={m.provider}>
                  <label className="opt" aria-disabled={blocked || undefined} style={blocked ? { opacity: 0.6 } : undefined}>
                    <input type="radio" name="payment" value={m.provider} checked={pay === m.provider} disabled={blocked} aria-describedby={blocked ? "cod-limit-msg" : undefined} onChange={() => setPay(m.provider)} />
                    <span>{m.label || PAY_LABEL[m.provider] || m.provider}</span>
                  </label>
                  {blocked && (
                    <p id="cod-limit-msg" className="mut" role="status" style={{ margin: "2px 0 8px 30px" }}>
                      {codMessage(m, methods)}
                    </p>
                  )}
                </div>
              );
            })
          )}
          {methods !== null && methods.length > 0 && !pay && <p className="msg err">Cash on delivery is not available for this order and no online payment is set up for this shop. Please reduce the order value.</p>}
        </fieldset>

        <div className="box">
          <div className="field">
            <label htmlFor="co-note">
              Order notes <span className="mut">(optional)</span>
            </label>
            <textarea id="co-note" rows={3} maxLength={1000} {...register("note")} />
          </div>
        </div>

        <button className="btn gold full" type="submit" disabled={busy || checking || methods?.length === 0 || (methods !== null && !pay)} aria-busy={busy}>
          {busy ? "Placing your order…" : `Place order · ${formatINR(t.grandTotalMinor)}`}
        </button>
        <p className="note">By placing the order you agree to the shop’s terms. Totals are confirmed by the shop when the order is placed.</p>
      </form>

      <aside className="sum box" style={{ margin: 0 }} aria-label="Order summary">
        <h2 style={{ fontSize: "1.25rem" }}>Order summary</h2>
        {lines.map((l) => (
          <div className="li sm" key={l.variantId}>
            <div className="top">
              <div className="ph">{l.imageUrl ? <Image src={l.imageUrl} alt="" fill sizes="64px" placeholder="blur" blurDataURL={BLUR} /> : <RingIcon />}</div>
              <div>
                <h3>{l.title}</h3>
                <small>Quantity {l.quantity}</small>
                {!l.available && <p className="msg err">No longer available</p>}
              </div>
              <b>{formatINR(l.lineTotalMinor)}</b>
            </div>
            {l.priceBreakdown && l.priceBreakdown.length > 0 && (
              <details>
                <summary>Price breakdown{l.quantity > 1 ? ` (per piece)` : ""}</summary>
                <Breakdown lines={l.priceBreakdown} />
              </details>
            )}
          </div>
        ))}

        {flags.discounts && (
          <div className="coupon">
            {t.discount?.code || t.discountMinor > 0 ? (
              <p>
                <span className="pill">{t.discount?.code || t.discount?.title || "Discount"}</span>{" "}
                <button type="button" className="lnk" onClick={removeCoupon}>
                  Remove coupon
                </button>
              </p>
            ) : (
              <>
                <div className="row">
                  <label className="sr-only" htmlFor="co-coupon">
                    Coupon code
                  </label>
                  <input id="co-coupon" type="text" placeholder="Coupon code" maxLength={40} value={coupon} onChange={(e) => setCoupon(e.target.value)} style={{ flex: 1, minWidth: 0 }} autoComplete="off" />
                  <button type="button" className="btn alt" disabled={!coupon.trim()} onClick={applyCoupon} style={{ padding: "10px 18px" }}>
                    Apply
                  </button>
                </div>
              </>
            )}
            <div role="status" aria-live="polite">{couponMsg && <p className={`msg ${couponMsg.ok ? "ok" : "err"}`}>{couponMsg.text}</p>}</div>
          </div>
        )}

        <table className="bk" aria-label="Order totals">
          <tbody>
            <tr>
              <td>Subtotal</td>
              <td>{formatINR(t.subtotalMinor)}</td>
            </tr>
            {t.discountMinor > 0 && (
              <tr>
                <td>Discount</td>
                <td>-{formatINR(t.discountMinor)}</td>
              </tr>
            )}
            <tr>
              <td>Delivery</td>
              <td>{!verified ? "Enter your city" : t.shippingMinor === 0 ? "Free" : formatINR(t.shippingMinor)}</td>
            </tr>
            {t.taxMinor > 0 && (
              <tr>
                <td>Tax</td>
                <td>{formatINR(t.taxMinor)}</td>
              </tr>
            )}
            <tr>
              <td>Total</td>
              <td>{formatINR(t.grandTotalMinor)}</td>
            </tr>
          </tbody>
        </table>
        <p className="note">Inclusive of making charges and GST. Price follows today’s gold rate.</p>
      </aside>
    </div>
  );
}
