"use client";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { bff } from "@/lib/client";
import { loginSchema } from "@/lib/schemas";
import type { Customer } from "@/lib/types";
import { FormMessage, TextField } from "../forms";
import { useFlow } from "./flow";
import { GoogleSection } from "./GoogleSection";

type Values = z.input<typeof loginSchema>;

export function LoginForm({ next, reset, registered }: { next: string | null; reset?: boolean; registered?: boolean }) {
  const flow = useFlow(next);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const { register, handleSubmit, formState } = useForm<Values>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } });

  async function submit(v: Values) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const r = await bff<{ customer: Customer | null }>("/api/auth/login", { method: "POST", body: v });
    busyRef.current = false;
    setBusy(false);
    if (r.ok) return flow.done(r.data.customer);
    if (r.error.code === "EMAIL_NOT_VERIFIED") {
      flow.go("verify", { email: v.email });
      return;
    }
    setError(r.error.message);
  }

  return (
    <div className="auth">
      <flow.Title>Log in</flow.Title>
      {reset && <p className="msg ok" role="status">Password updated. Log in with your new password.</p>}
      {registered && <p className="msg ok" role="status">Your email is verified. Log in to continue.</p>}
      <form className="form" onSubmit={handleSubmit(submit)} noValidate aria-label="Log in">
        <FormMessage kind="err">{error}</FormMessage>
        <TextField idPrefix="login" label="Email" type="email" autoComplete="email" inputMode="email" reg={register("email")} error={formState.errors.email} />
        <TextField idPrefix="login" label="Password" type="password" autoComplete="current-password" reg={register("password")} error={formState.errors.password} />
        <button className="btn full" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>
      <GoogleSection flow={flow} />
      <p className="note links">
        {flow.link("forgot", "Forgot your password?", undefined, "lnk")}
        <span>New here? {flow.link("register", "Create an account", undefined, "lnk")}</span>
      </p>
    </div>
  );
}
