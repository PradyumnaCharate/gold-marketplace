"use client";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useAuth } from "@/lib/auth-store";
import { bff } from "@/lib/client";
import type { Customer } from "@/lib/types";
import { FormMessage, TextField } from "../forms";

const schema = z.object({ name: z.string().trim().min(1, "Enter your name.").max(120), phone: z.string().trim().max(40).optional(), acceptsMarketing: z.boolean() });
type Values = z.input<typeof schema>;

export function ProfileForm() {
  const customer = useAuth((s) => s.customer)!;
  const setCustomer = useAuth((s) => s.setCustomer);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const { register, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: customer.name || "", phone: customer.phone || "", acceptsMarketing: customer.acceptsMarketing },
  });

  async function submit(v: Values) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMsg(null);
    const r = await bff<Customer>("/api/account/profile", { method: "PATCH", body: { name: v.name, phone: v.phone ?? "", acceptsMarketing: v.acceptsMarketing } });
    busyRef.current = false;
    setBusy(false);
    if (r.ok) {
      setCustomer(r.data);
      setMsg({ kind: "ok", text: "Your details are saved." });
    } else setMsg({ kind: "err", text: r.error.message });
  }

  return (
    <div>
      <h2 style={{ fontSize: "1.5rem", marginBottom: 12 }}>Your details</h2>
      <form className="form" onSubmit={handleSubmit(submit)} noValidate aria-label="Profile" style={{ maxWidth: 460 }}>
        <div className="field">
          <label htmlFor="pf-email">Email</label>
          <input id="pf-email" type="email" value={customer.email} readOnly aria-readonly="true" />
          <small className="hint">To change your email, contact the shop.</small>
        </div>
        <TextField idPrefix="pf" label="Full name" autoComplete="name" reg={register("name")} error={formState.errors.name} />
        <TextField idPrefix="pf" label="Phone" type="tel" autoComplete="tel" optional reg={register("phone")} error={formState.errors.phone} />
        <label className="chk">
          <input type="checkbox" {...register("acceptsMarketing")} /> Send me news and offers by email
        </label>
        <FormMessage kind={msg?.kind ?? "ok"}>{msg?.text}</FormMessage>
        <button className="btn" type="submit" disabled={busy} aria-busy={busy} style={{ justifySelf: "start" }}>
          {busy ? "Saving…" : "Save changes"}
        </button>
      </form>
    </div>
  );
}
