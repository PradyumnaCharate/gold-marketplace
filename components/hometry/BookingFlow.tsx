"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { bff, fieldErrors } from "@/lib/client";
import { useAuth } from "@/lib/auth-store";
import { LoginLink } from "../auth/LoginLink";
import { bookingError, dayLabel, seatsLeft, shortlistLimit, windowLabel } from "@/lib/home-try";
import { useShortlist } from "@/lib/shortlist";
import { useStore } from "@/lib/store";
import type { HomeTryBooking, HomeTryConfig, HomeTrySlotDay } from "@/lib/types";

interface Slots {
  timezone: string;
  today: string;
  days: HomeTrySlotDay[];
}

/** Shortlist, slot, address: one page, three steps. Everything the shopper sees as available comes from the backend; nothing is guessed here. */
export function BookingFlow({ config }: { config: HomeTryConfig }) {
  const router = useRouter();
  const toast = useStore((s) => s.showToast);
  const customer = useAuth((s) => s.customer);
  const authLoaded = useAuth((s) => s.loaded);
  const items = useShortlist((s) => s.items);
  const loaded = useShortlist((s) => s.loaded);
  const remove = useShortlist((s) => s.remove);
  const clear = useShortlist((s) => s.clear);
  const limit = shortlistLimit(config.maxItems);

  const [slots, setSlots] = useState<Slots | null>(null);
  const [slotError, setSlotError] = useState("");
  const [date, setDate] = useState("");
  const [start, setStart] = useState("");
  const [f, setF] = useState({ name: "", phone: "", email: "", line1: "", line2: "", city: config.serviceCities.length === 1 ? config.serviceCities[0] : "", postalCode: "", landmark: "", notes: "" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ text: string; login?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = useRef<string>("");
  const prefilled = useRef(false);

  const loadSlots = async () => {
    const r = await bff<Slots>("/api/home-try/slots");
    if (!r.ok) return setSlotError("We could not load the available times. Please refresh the page.");
    setSlotError("");
    setSlots(r.data);
    setDate((d) => (d && r.data.days.some((x) => x.date === d) ? d : r.data.days[0]?.date || ""));
  };
  useEffect(() => {
    void loadSlots();
  }, []);

  // a signed-in customer's contact details, once
  useEffect(() => {
    if (!customer || prefilled.current) return;
    prefilled.current = true;
    setF((x) => ({ ...x, name: x.name || customer.name || "", phone: x.phone || customer.phone || "", email: customer.email }));
  }, [customer]);

  const day = slots?.days.find((d) => d.date === date);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const blocked = config.requireLogin && authLoaded && !customer;
  const tooMany = items.length > limit;

  const validate = () => {
    const e: Record<string, string> = {};
    if (!items.length) e.items = "Add at least one piece to your shortlist first.";
    if (tooMany) e.items = `You can try at most ${limit} ${limit === 1 ? "piece" : "pieces"}. Please remove some.`;
    if (!date || !start) e.slot = "Choose a day and a time.";
    if (!f.name.trim()) e.name = "Enter your name.";
    if (f.phone.trim().length < 5) e.phone = "Enter a phone number we can call.";
    if (!customer && !/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = "Enter a valid email address.";
    if (!f.line1.trim()) e.line1 = "Enter the address.";
    if (!f.city.trim()) e.city = "Choose the city.";
    return e;
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (busy) return;
    const e = validate();
    setErrs(e);
    setMsg(null);
    if (Object.keys(e).length) {
      const first = Object.keys(e)[0];
      document.getElementById(first === "items" ? "ht-items" : first === "slot" ? "ht-slots" : `ht-${first}`)?.focus();
      return;
    }
    setBusy(true);
    attempt.current ||= crypto.randomUUID();
    const r = await bff<HomeTryBooking>("/api/home-try/bookings", {
      method: "POST",
      body: {
        attemptId: attempt.current,
        items: items.map((i) => ({ variantId: i.variantId })),
        slot: { date, start },
        address: { name: f.name.trim(), phone: f.phone.trim(), line1: f.line1.trim(), ...(f.line2.trim() ? { line2: f.line2.trim() } : {}), city: f.city.trim(), ...(f.postalCode.trim() ? { postalCode: f.postalCode.trim() } : {}), ...(f.landmark.trim() ? { landmark: f.landmark.trim() } : {}) },
        ...(customer ? {} : { contact: { name: f.name.trim(), phone: f.phone.trim(), email: f.email.trim() } }),
        ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
      },
    });
    setBusy(false);
    if (r.ok) {
      clear();
      toast("Your home visit is requested.");
      router.push(`/try-at-home/booking/${r.data.id}`);
      return;
    }
    attempt.current = ""; // a definitive answer: the next try is a new attempt
    const be = bookingError(r.error.code, r.error.details);
    setMsg({ text: be.text, login: be.login });
    if (be.slot) {
      setStart("");
      void loadSlots();
    }
    if (be.problems?.length) for (const p of be.problems) remove(p.variantId);
    setErrs(fieldErrors(r.error.details));
  };

  return (
    <form className="htflow" onSubmit={submit} noValidate>
      <section className="box" aria-labelledby="ht-s1">
        <h2 id="ht-s1">1. Your shortlist</h2>
        {!loaded ? (
          <div className="sk" style={{ height: 80, borderRadius: 12 }} aria-busy="true" />
        ) : items.length === 0 ? (
          <p className="mut" id="ht-items" tabIndex={-1}>
            Nothing here yet. Open a piece and tap “Add to try-at-home shortlist”.{" "}
            <Link href="/shop" className="ul">
              Browse jewellery
            </Link>
          </p>
        ) : (
          <>
            <p className="mut" id="ht-items" tabIndex={-1}>
              {items.length} of {limit} pieces
            </p>
            <ul className="htlist">
              {items.map((i) => (
                <li key={i.variantId}>
                  {i.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/_next/image?url=${encodeURIComponent(i.imageUrl)}&w=96&q=75`} alt="" width={56} height={56} />
                  ) : (
                    <span className="htph" aria-hidden="true" />
                  )}
                  <Link href={`/p/${i.slug}`}>{i.title}</Link>
                  <button type="button" className="lnk" onClick={() => remove(i.variantId)} aria-label={`Remove ${i.title} from the shortlist`}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {errs.items && (
          <p className="msg err" role="alert">
            {errs.items}
          </p>
        )}
      </section>

      <section className="box" aria-labelledby="ht-s2">
        <h2 id="ht-s2">2. Pick a time</h2>
        {slotError && (
          <p className="msg err" role="alert">
            {slotError}
          </p>
        )}
        {!slots && !slotError && <div className="sk" style={{ height: 210, borderRadius: 12 }} aria-busy="true" />}
        {slots && slots.days.length === 0 && <p className="mut">No times are open right now. Please check back soon.</p>}
        {slots && slots.days.length > 0 && (
          <div id="ht-slots" tabIndex={-1}>
            <div className="htdays" role="radiogroup" aria-label="Day">
              {slots.days.map((d) => (
                <label key={d.date} className={`htday${d.date === date ? " on" : ""}`}>
                  <input type="radio" name="day" value={d.date} checked={d.date === date} onChange={() => { setDate(d.date); setStart(""); }} />
                  {dayLabel(d.date)}
                </label>
              ))}
            </div>
            <div className="htwins" role="radiogroup" aria-label={`Times on ${date ? dayLabel(date) : ""}`}>
              {day?.windows.map((w) => {
                const full = w.remaining < 1;
                return (
                  <label key={w.start} className={`htwin${w.start === start ? " on" : ""}${full ? " full" : ""}`}>
                    <input type="radio" name="win" value={w.start} checked={w.start === start} disabled={full} onChange={() => setStart(w.start)} />
                    <b>{windowLabel(w.start, w.end)}</b>
                    <small>{full ? "Full" : w.remaining === 1 ? "1 place left" : `${w.remaining} places left`}</small>
                  </label>
                );
              })}
            </div>
            {start && seatsLeft(slots.days, date, start) < 1 && <p className="msg err">That time is now full.</p>}
          </div>
        )}
        {errs.slot && (
          <p className="msg err" role="alert">
            {errs.slot}
          </p>
        )}
      </section>

      <section className="box" aria-labelledby="ht-s3">
        <h2 id="ht-s3">3. Where should we come?</h2>
        <p className="mut">
          Home visits are available only in {config.serviceCities.length ? config.serviceCities.join(", ") : "selected areas"}.
        </p>
        {blocked ? (
          <p>
            Please{" "}
            <LoginLink className="ul" next="/try-at-home">
              log in
            </LoginLink>{" "}
            to book a home visit.
          </p>
        ) : (
          <div className="htfields">
            <Field id="name" label="Name" error={errs.name}>
              <input id="ht-name" value={f.name} onChange={set("name")} autoComplete="name" aria-invalid={!!errs.name} aria-describedby={errs.name ? "ht-name-e" : undefined} />
            </Field>
            <Field id="phone" label="Phone" error={errs.phone}>
              <input id="ht-phone" type="tel" inputMode="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" aria-invalid={!!errs.phone} aria-describedby={errs.phone ? "ht-phone-e" : undefined} />
            </Field>
            {!customer && (
              <Field wide id="email" label="Email" error={errs.email}>
                <input id="ht-email" type="email" inputMode="email" value={f.email} onChange={set("email")} autoComplete="email" aria-invalid={!!errs.email} aria-describedby={errs.email ? "ht-email-e" : undefined} />
              </Field>
            )}
            <Field wide id="line1" label="Address" error={errs.line1}>
              <input id="ht-line1" value={f.line1} onChange={set("line1")} autoComplete="address-line1" aria-invalid={!!errs.line1} aria-describedby={errs.line1 ? "ht-line1-e" : undefined} />
            </Field>
            <Field id="line2" label="Flat, building, area (optional)">
              <input id="ht-line2" value={f.line2} onChange={set("line2")} autoComplete="address-line2" />
            </Field>
            <Field id="city" label="City" error={errs.city}>
              {config.serviceCities.length > 1 ? (
                <select id="ht-city" value={f.city} onChange={set("city")} aria-invalid={!!errs.city}>
                  <option value="">Choose a city</option>
                  {config.serviceCities.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              ) : (
                <input id="ht-city" value={f.city} onChange={set("city")} readOnly={config.serviceCities.length === 1} aria-invalid={!!errs.city} aria-describedby={errs.city ? "ht-city-e" : undefined} />
              )}
            </Field>
            <Field id="postalCode" label="PIN code (optional)">
              <input id="ht-postalCode" inputMode="numeric" value={f.postalCode} onChange={set("postalCode")} autoComplete="postal-code" />
            </Field>
            <Field id="landmark" label="Landmark (optional)">
              <input id="ht-landmark" value={f.landmark} onChange={set("landmark")} />
            </Field>
            <Field wide id="notes" label="Anything we should know (optional)">
              <textarea id="ht-notes" rows={3} value={f.notes} onChange={set("notes")} maxLength={1000} />
            </Field>
          </div>
        )}
        {config.instructions && <p className="mut" style={{ marginTop: 10 }}>{config.instructions}</p>}
      </section>

      <div role="alert" aria-live="assertive">
        {msg && (
          <p className="msg err">
            {msg.text}{" "}
            {msg.login && (
              <LoginLink className="ul" next="/try-at-home">
                Log in
              </LoginLink>
            )}
          </p>
        )}
      </div>
      <button type="submit" className="btn gold" disabled={busy || blocked} aria-busy={busy}>
        {busy ? "Requesting…" : "Request home visit"}
      </button>
      <p className="mut small">You pay only for the pieces you keep. Nothing is charged now.</p>
    </form>
  );
}

function Field({ id, label, error, wide, children }: { id: string; label: string; error?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={wide ? "field wide" : "field"}>
      <label htmlFor={`ht-${id}`}>{label}</label>
      {children}
      {error && (
        <p id={`ht-${id}-e`} className="msg err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
