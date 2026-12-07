"use client";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFlags } from "@/lib/flags";
import { browserDeps, runGateway } from "@/lib/gateways";
import { bff } from "@/lib/client";
import { formatINR } from "@/lib/money";
import { statusLabel, timelineFor } from "@/lib/order-status";
import { useStore } from "@/lib/store";
import type { OrderView as Order } from "@/lib/types";
import { LoginLink } from "./auth/LoginLink";
import { FormMessage } from "./forms";
import { BLUR, RingIcon } from "./ProductImage";
import { Breakdown } from "./ProductBuy";

const when = (s?: string | null) => (s ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(s)) : "");

export function OrderView({ id }: { id: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "missing" | "error">("loading");
  const [error, setError] = useState("");
  const [payMsg, setPayMsg] = useState("");
  const [paying, setPaying] = useState(false);
  const refreshCart = useStore((s) => s.refresh);
  const flags = useFlags();
  const polls = useRef(0);
  const head = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    const r = await bff<Order>(`/api/orders/${id}`);
    if (r.ok) {
      setOrder(r.data);
      setState("ok");
    } else if (r.error.status === 404) setState("missing");
    else {
      setError(r.error.message);
      setState("error");
    }
  }, [id]);

  useEffect(() => {
    void load();
    void refreshCart();
  }, [load, refreshCart]);
  useEffect(() => {
    if (state === "ok") head.current?.focus();
  }, [state]);
  // a gateway payment is confirmed by a webhook: look again for a little while
  useEffect(() => {
    if (order?.status !== "pending_payment") return;
    const t = setInterval(() => {
      if (++polls.current > 20) return clearInterval(t);
      void load();
    }, 3000);
    return () => clearInterval(t);
  }, [order?.status, load]);

  async function payNow() {
    if (!order || paying) return;
    setPaying(true);
    setPayMsg("");
    const provider = order.paymentMethod;
    const r = await bff<{ payment: { provider: string; clientPayload: unknown } }>(`/api/orders/${id}/pay`, { method: "POST", body: { paymentMethod: provider } });
    if (!r.ok) {
      setPayMsg(r.error.message);
      setPaying(false);
      return;
    }
    try {
      const out = await runGateway(r.data.payment.provider, r.data.payment.clientPayload, { shopName: flags.shopName, email: order.email, themeColor: flags.themeColor }, browserDeps());
      if (out.status === "failed") setPayMsg(out.message || "The payment failed. You can try again.");
      else if (out.status === "success") {
        await bff("/api/checkout/complete", { method: "POST" });
        polls.current = 0;
      }
    } catch {
      setPayMsg("The payment window could not be opened. Please try again.");
    }
    await load();
    setPaying(false);
  }

  if (state === "loading") return <div className="sk" aria-busy="true" aria-label="Loading your order" style={{ minHeight: 900, borderRadius: 12 }} />;
  if (state === "missing")
    return (
      <div className="empty">
        <h2 style={{ color: "var(--ink)", marginBottom: 10 }}>We can’t find this order</h2>
        <p>
          Orders placed as a guest open only on the device used to order. If you have an account, <LoginLink next={`/orders/${id}`}>log in</LoginLink> to see it.
        </p>
        <Link className="btn" href="/shop" style={{ marginTop: 18 }}>
          Browse jewellery
        </Link>
      </div>
    );
  if (state === "error" || !order)
    return (
      <div>
        <FormMessage kind="err">{error || "We could not load this order."}</FormMessage>
        <button className="btn alt" type="button" onClick={() => { setState("loading"); void load(); }}>
          Try again
        </button>
      </div>
    );

  const steps = timelineFor(order);
  const t = order.totals;
  const a = order.shippingAddress;
  const canPay = order.status === "pending_payment" && order.paymentMethod !== "manual";
  return (
    <div className="ord">
      <div>
        <h1 ref={head} tabIndex={-1} style={{ fontSize: "clamp(1.7rem,3.4vw,2.5rem)" }}>
          Order #{order.number}
        </h1>
        <p className="mut">
          Placed {when(order.placedAt)} · <span className="pill">{statusLabel(order)}</span>
        </p>
        {order.status === "placed" && order.paymentMethod === "manual" && <p className="msg ok" role="status">Thank you. We have your order and will contact you to confirm it. A confirmation was sent to {order.email}.</p>}
        {order.status === "paid" && <p className="msg ok" role="status">Thank you, your payment is received. A confirmation was sent to {order.email}.</p>}
        {canPay && (
          <div className="box g" role="status">
            <p>Your payment has not been completed yet. Your pieces are held for a short time.</p>
            <button className="btn gold" type="button" onClick={payNow} disabled={paying} aria-busy={paying} style={{ marginTop: 10 }}>
              {paying ? "Opening payment…" : "Pay now"}
            </button>
            <FormMessage kind="err">{payMsg}</FormMessage>
          </div>
        )}

        <h2 style={{ fontSize: "1.35rem", margin: "22px 0 8px" }}>Progress</h2>
        <ol className="tl" aria-label="Order progress">
          {steps.map((s) => (
            <li key={s.key} className={s.state} aria-current={s.state === "current" ? "step" : undefined}>
              <b>{s.label}</b>
              <span className="sr-only"> ({s.state === "done" ? "done" : s.state === "current" ? "in progress" : s.state === "bad" ? "stopped" : "not yet"})</span>
              {s.at ? <small> {when(s.at)}</small> : null}
              {s.detail ? <small className="d">{s.detail}</small> : null}
            </li>
          ))}
        </ol>

        <h2 style={{ fontSize: "1.35rem", margin: "22px 0 8px" }}>Items</h2>
        {order.items.map((i) => (
          <div className="li" key={i.variantId}>
            <div className="top">
              <div className="ph">{i.imageUrl ? <Image src={i.imageUrl} alt={i.title} fill sizes="84px" placeholder="blur" blurDataURL={BLUR} /> : <RingIcon />}</div>
              <div>
                <h3>{i.title}</h3>
                {i.variantTitle && <small>{i.variantTitle}</small>}
                <p className="mut">Quantity {i.quantity}</p>
              </div>
              <b>{formatINR(i.lineTotalMinor)}</b>
            </div>
            {i.priceBreakdown && i.priceBreakdown.length > 0 && (
              <details>
                <summary>Price breakdown{i.quantity > 1 ? ` (per piece, ${formatINR(i.unitAmountMinor)} each)` : ""}</summary>
                <Breakdown lines={i.priceBreakdown} />
              </details>
            )}
          </div>
        ))}
      </div>
      <aside className="box" aria-label="Order totals" style={{ margin: 0 }}>
        <h2 style={{ fontSize: "1.25rem" }}>Summary</h2>
        <table className="bk" aria-label="Totals">
          <tbody>
            <tr><td>Subtotal</td><td>{formatINR(t.subtotalMinor)}</td></tr>
            {t.discountMinor > 0 && <tr><td>Discount{order.discount?.code ? ` (${order.discount.code})` : ""}</td><td>-{formatINR(t.discountMinor)}</td></tr>}
            <tr><td>Delivery{order.shippingMethodName ? ` · ${order.shippingMethodName}` : ""}</td><td>{t.shippingMinor === 0 ? "Free" : formatINR(t.shippingMinor)}</td></tr>
            {t.taxMinor > 0 && <tr><td>Tax</td><td>{formatINR(t.taxMinor)}</td></tr>}
            <tr><td>Total</td><td>{formatINR(t.grandTotalMinor)}</td></tr>
          </tbody>
        </table>
        <h3 style={{ fontSize: "1.1rem", marginTop: 14 }}>Delivery address</h3>
        {a ? (
          <address className="mut" style={{ fontStyle: "normal" }}>
            {[a.name, a.line1, a.line2, [a.city, a.postalCode].filter(Boolean).join(" "), a.region].filter(Boolean).map((l, k) => (
              <span key={k} style={{ display: "block" }}>{l}</span>
            ))}
            {a.phone && <span style={{ display: "block" }}>{a.phone}</span>}
          </address>
        ) : (
          <p className="mut">No delivery needed.</p>
        )}
        <h3 style={{ fontSize: "1.1rem", marginTop: 14 }}>Payment</h3>
        <p className="mut">{order.paymentMethod === "manual" ? "Cash on delivery" : `Online payment (${order.paymentMethod})`}</p>
        {order.note ? <><h3 style={{ fontSize: "1.1rem", marginTop: 14 }}>Your note</h3><p className="mut">{order.note}</p></> : null}
        <Link className="btn alt full" href="/shop" style={{ marginTop: 16 }}>
          Continue shopping
        </Link>
      </aside>
    </div>
  );
}
