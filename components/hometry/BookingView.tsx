"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { bff } from "@/lib/client";
import { dayLabel, statusText, windowLabel } from "@/lib/home-try";
import { formatGrams } from "@/lib/money";
import type { HomeTryBooking } from "@/lib/types";
import { FormMessage } from "../forms";

const stamp = (s: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(s));
const ACTIONS: Record<string, string> = { create: "Requested", confirm: "Confirmed", assign: "Agent assigned", out_for_delivery: "On the way", complete: "Completed", cancel: "Cancelled", no_show: "Missed" };

/** A booking, for the customer who made it, or for the guest on the device that booked it (the token is in an httpOnly cookie). */
export function BookingView({ id }: { id: string }) {
  const [b, setB] = useState<HomeTryBooking | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [reason, setReason] = useState("");
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    let dead = false;
    void bff<HomeTryBooking>(`/api/home-try/bookings/${id}`).then((r) => {
      if (dead) return;
      if (r.ok) {
        setB(r.data);
        setState("ready");
      } else setState("missing");
    });
    return () => {
      dead = true;
    };
  }, [id]);

  const cancel = async () => {
    setBusy(true);
    setErr("");
    const r = await bff<HomeTryBooking>(`/api/home-try/bookings/${id}/cancel`, { method: "POST", body: reason.trim() ? { reason: reason.trim() } : {} });
    setBusy(false);
    if (r.ok) {
      setB(r.data);
      setAsk(false);
    } else setErr(r.error.code === "CANCEL_TOO_LATE" ? "It is too close to the visit to cancel online. Please keep the slot or reschedule by booking a new one." : "We could not cancel the visit. Please try again.");
  };

  if (state === "loading") return <div className="sk" aria-busy="true" aria-label="Loading your booking" style={{ height: 260, borderRadius: 12 }} />;
  if (state === "missing" || !b) {
    return (
      <div className="empty">
        <h1 style={{ fontSize: "1.6rem" }}>We could not find this visit</h1>
        <p>If you booked as a guest, open this page on the device you used to book.</p>
        <Link className="btn" href="/try-at-home" style={{ marginTop: 14 }}>
          Book a home visit
        </Link>
      </div>
    );
  }
  const open = b.status === "requested" || b.status === "confirmed";
  return (
    <div className="htview">
      <h1 style={{ fontSize: "clamp(1.8rem,3.6vw,2.6rem)" }}>Home visit {b.number ? `#${b.number}` : ""}</h1>
      <p role="status">
        <span className="pill">{statusText(b.status)}</span>
        {b.status === "requested" && <span className="mut"> We will confirm your slot shortly.</span>}
      </p>
      <section className="box">
        <h2 style={{ fontSize: "1.3rem" }}>When and where</h2>
        {b.slot && (
          <p>
            <b>{dayLabel(b.slot.date)}</b>, {windowLabel(b.slot.start, b.slot.end)}
          </p>
        )}
        {b.address && (
          <p className="mut">
            {[b.address.name, b.address.line1, b.address.line2, b.address.landmark, b.address.city, b.address.postalCode].filter(Boolean).join(", ")}
            {b.address.phone ? ` · ${b.address.phone}` : ""}
          </p>
        )}
      </section>
      <section className="box">
        <h2 style={{ fontSize: "1.3rem" }}>Pieces to try</h2>
        <ul className="htlist">
          {(b.items || []).map((i) => (
            <li key={i.variantId}>
              {i.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/_next/image?url=${encodeURIComponent(i.imageUrl)}&w=96&q=75`} alt="" width={56} height={56} />
              ) : (
                <span className="htph" aria-hidden="true" />
              )}
              <span>
                {i.title}
                <small className="mut" style={{ display: "block" }}>
                  {[i.karat, formatGrams(i.weightGrams)].filter(Boolean).join(" · ")}
                  {i.outcome && i.outcome !== "pending" ? ` · ${i.outcome === "kept" ? "Kept" : "Returned"}` : ""}
                </small>
              </span>
            </li>
          ))}
        </ul>
      </section>
      {b.timeline && b.timeline.length > 0 && (
        <section className="box">
          <h2 style={{ fontSize: "1.3rem" }}>Progress</h2>
          <ol className="tl">
            {b.timeline.map((t, i) => (
              <li key={i}>
                <b>{ACTIONS[t.action] || statusText(t.to || t.action)}</b> <span className="mut">{stamp(t.at)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {b.status === "cancelled" && b.cancelReason && <p className="mut">Reason: {b.cancelReason}</p>}
      {open && b.canCancel && (
        <section className="box">
          {!ask ? (
            <button type="button" className="btn alt" onClick={() => setAsk(true)}>
              Cancel this visit
            </button>
          ) : (
            <div className="htfields">
              <div className="field">
                <label htmlFor="cancel-reason">Reason (optional)</label>
                <textarea id="cancel-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
              </div>
              <div className="btns">
                <button type="button" className="btn" onClick={cancel} disabled={busy}>
                  Yes, cancel the visit
                </button>
                <button type="button" className="btn alt" onClick={() => setAsk(false)}>
                  Keep it
                </button>
              </div>
            </div>
          )}
          {b.cancellableUntil && <p className="mut small">You can cancel online until {stamp(b.cancellableUntil)}.</p>}
          <FormMessage kind="err">{err}</FormMessage>
        </section>
      )}
      {open && !b.canCancel && <p className="mut">The visit is close, so it can no longer be cancelled online.</p>}
    </div>
  );
}
