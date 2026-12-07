"use client";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { bff, fieldErrors } from "@/lib/client";
import { registerSchema } from "@/lib/schemas";
import { FormMessage, TextField } from "../forms";
import { useFlow } from "./flow";
import { GoogleSection } from "./GoogleSection";

type Values = z.input<typeof registerSchema>;

export function RegisterForm({ next }: { next: string | null }) {
  const flow = useFlow(next);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const { register, handleSubmit, formState, setError: setFieldError } = useForm<Values>({ resolver: zodResolver(registerSchema), defaultValues: { email: "", name: "", password: "" } });

  async function submit(v: Values) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const r = await bff("/api/auth/register", { method: "POST", body: v });
    busyRef.current = false;
    setBusy(false);
    if (r.ok) {
      flow.go("verify", { email: v.email });
      return;
    }
    const f = fieldErrors(r.error.details);
    if (f.email || f.password) {
      if (f.email) setFieldError("email", { message: r.error.code === "EMAIL_TAKEN" ? "An account with this email already exists." : f.email });
      if (f.password) setFieldError("password", { message: r.error.message });
    } else setError(r.error.message);
  }

  return (
    <div className="auth">
      <flow.Title>Create your account</flow.Title>
      <form className="form" onSubmit={handleSubmit(submit)} noValidate aria-label="Create account">
        <FormMessage kind="err">{error}</FormMessage>
        <TextField idPrefix="reg" label="Full name" autoComplete="name" reg={register("name")} error={formState.errors.name} />
        <TextField idPrefix="reg" label="Email" type="email" autoComplete="email" inputMode="email" reg={register("email")} error={formState.errors.email} />
        <TextField idPrefix="reg" label="Password" type="password" autoComplete="new-password" hint="At least 10 characters." reg={register("password")} error={formState.errors.password} />
        <button className="btn full" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? "Creating account…" : "Create account"}
        </button>
      </form>
      <GoogleSection flow={flow} />
      <p className="note links">
        <span>Already registered? {flow.link("login", "Log in", undefined, "lnk")}</span>
      </p>
    </div>
  );
}
