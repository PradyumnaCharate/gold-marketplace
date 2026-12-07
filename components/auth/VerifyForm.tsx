"use client";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { bff } from "@/lib/client";
import { email as emailField, otp } from "@/lib/schemas";
import type { Customer } from "@/lib/types";
import { FormMessage, TextField } from "../forms";
import { useFlow } from "./flow";

const schema = z.object({ email: emailField, otp });
type Values = z.input<typeof schema>;

export function VerifyForm({ email: initialEmail, next }: { email: string | null; next: string | null }) {
  const flow = useFlow(next);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const busyRef = useRef(false);
  const { register, handleSubmit, formState, getValues, trigger, setFocus } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: initialEmail || "", otp: "" } });

  useEffect(() => {
    setFocus(initialEmail ? "otp" : "email");
  }, [setFocus, initialEmail]);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function submit(v: Values) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const r = await bff<{ customer: Customer | null }>("/api/auth/verify-email", { method: "POST", body: v });
    busyRef.current = false;
    setBusy(false);
    if (r.ok) return flow.done(r.data.customer);
    setError(r.error.message);
  }

  async function resend() {
    if (!(await trigger("email"))) return;
    setError("");
    const r = await bff("/api/auth/resend-otp", { method: "POST", body: { email: getValues("email") } });
    if (r.ok) {
      setInfo("If that email has an account waiting for verification, we sent a new code.");
      setCooldown(30);
    } else setError(r.error.message);
  }

  return (
    <div className="auth">
      <flow.Title>Verify your email</flow.Title>
      <p className="mut">We sent a 6-digit code to your email. Enter it below to finish creating your account.</p>
      <form className="form" onSubmit={handleSubmit(submit)} noValidate aria-label="Verify email">
        <FormMessage kind="err">{error}</FormMessage>
        <TextField idPrefix="ver" label="Email" type="email" autoComplete="email" inputMode="email" reg={register("email")} error={formState.errors.email} />
        <TextField idPrefix="ver" label="Verification code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]*" reg={register("otp")} error={formState.errors.otp} />
        <button className="btn full" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? "Verifying…" : "Verify and continue"}
        </button>
      </form>
      <FormMessage kind="ok">{info}</FormMessage>
      <p className="note links">
        <button type="button" className="lnk" onClick={resend} disabled={cooldown > 0}>
          {cooldown > 0 ? `Send a new code (${cooldown}s)` : "Send a new code"}
        </button>
        {flow.link("login", "Back to log in", undefined, "lnk")}
      </p>
    </div>
  );
}
