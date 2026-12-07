"use client";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { bff, fieldErrors } from "@/lib/client";
import { resetSchema } from "@/lib/schemas";
import { FormMessage, TextField } from "../forms";
import { useFlow } from "./flow";

type Values = z.input<typeof resetSchema>;

export function ResetForm({ email: initialEmail }: { email: string | null }) {
  const flow = useFlow(null);
  const [error, setError] = useState("");
  const [info] = useState(initialEmail ? "If that email has an account, we sent a code." : "");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const { register, handleSubmit, formState, setError: setFieldError } = useForm<Values>({ resolver: zodResolver(resetSchema), defaultValues: { email: initialEmail || "", otp: "", newPassword: "" } });

  async function submit(v: Values) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const r = await bff("/api/auth/reset-password", { method: "POST", body: v });
    busyRef.current = false;
    setBusy(false);
    if (r.ok) {
      flow.go("login", { notice: "reset" });
      return;
    }
    if (fieldErrors(r.error.details).password) setFieldError("newPassword", { message: r.error.message });
    else setError(r.error.message);
  }

  return (
    <div className="auth">
      <flow.Title>Choose a new password</flow.Title>
      <FormMessage kind="ok">{info}</FormMessage>
      <form className="form" onSubmit={handleSubmit(submit)} noValidate aria-label="Reset password">
        <FormMessage kind="err">{error}</FormMessage>
        <TextField idPrefix="rp" label="Email" type="email" autoComplete="email" inputMode="email" reg={register("email")} error={formState.errors.email} />
        <TextField idPrefix="rp" label="Code from the email" inputMode="numeric" autoComplete="one-time-code" maxLength={6} reg={register("otp")} error={formState.errors.otp} />
        <TextField idPrefix="rp" label="New password" type="password" autoComplete="new-password" hint="At least 10 characters." reg={register("newPassword")} error={formState.errors.newPassword} />
        <button className="btn full" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? "Saving…" : "Set new password"}
        </button>
      </form>
      <p className="note links">
        {flow.link("forgot", "Send a new code", undefined, "lnk")}
        {flow.link("login", "Back to log in", undefined, "lnk")}
      </p>
    </div>
  );
}
