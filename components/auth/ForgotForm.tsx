"use client";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { bff } from "@/lib/client";
import { emailOnlySchema } from "@/lib/schemas";
import { FormMessage, TextField } from "../forms";
import { useFlow } from "./flow";

type Values = z.input<typeof emailOnlySchema>;

export function ForgotForm() {
  const flow = useFlow(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const { register, handleSubmit, formState } = useForm<Values>({ resolver: zodResolver(emailOnlySchema), defaultValues: { email: "" } });

  async function submit(v: Values) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const r = await bff("/api/auth/forgot-password", { method: "POST", body: v });
    busyRef.current = false;
    setBusy(false);
    if (r.ok) flow.go("reset", { email: v.email });
    else setError(r.error.message);
  }

  return (
    <div className="auth">
      <flow.Title>Forgot your password?</flow.Title>
      <p className="mut">Enter your email and we will send you a 6-digit code to choose a new password.</p>
      <form className="form" onSubmit={handleSubmit(submit)} noValidate aria-label="Forgot password">
        <FormMessage kind="err">{error}</FormMessage>
        <TextField idPrefix="fp" label="Email" type="email" autoComplete="email" inputMode="email" reg={register("email")} error={formState.errors.email} />
        <button className="btn full" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? "Sending…" : "Send code"}
        </button>
      </form>
      <p className="note links">
        {flow.link("login", "Back to log in", undefined, "lnk")}
      </p>
    </div>
  );
}
