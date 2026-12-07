"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { bff } from "@/lib/client";
import { addressSchema } from "@/lib/schemas";
import type { Address } from "@/lib/types";
import { FormMessage, TextField } from "../forms";

type Values = z.input<typeof addressSchema>;
const EMPTY: Values = { name: "", phone: "", line1: "", line2: "", city: "", region: "", postalCode: "" };

function AddressForm({ initial, onSaved, onCancel }: { initial?: Address; onSaved: () => void; onCancel: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const { register, handleSubmit, formState, setFocus } = useForm<Values>({
    resolver: zodResolver(addressSchema),
    defaultValues: initial ? { name: initial.name || "", phone: initial.phone || "", line1: initial.line1, line2: initial.line2 || "", city: initial.city || "", region: initial.region || "", postalCode: initial.postalCode || "" } : EMPTY,
  });
  useEffect(() => setFocus("line1"), [setFocus]);

  async function submit(v: Values) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const r = await bff(initial ? `/api/account/addresses/${initial.id}` : "/api/account/addresses", { method: initial ? "PATCH" : "POST", body: v });
    busyRef.current = false;
    setBusy(false);
    if (r.ok) onSaved();
    else setError(r.error.message);
  }
  return (
    <form className="form box" onSubmit={handleSubmit(submit)} noValidate aria-label={initial ? "Edit address" : "Add address"}>
      <h3>{initial ? "Edit address" : "Add an address"}</h3>
      <FormMessage kind="err">{error}</FormMessage>
      <TextField idPrefix="ad" label="Name" autoComplete="name" optional reg={register("name")} error={formState.errors.name} />
      <TextField idPrefix="ad" label="Phone" type="tel" autoComplete="tel" optional reg={register("phone")} error={formState.errors.phone} />
      <TextField idPrefix="ad" label="Address" autoComplete="address-line1" reg={register("line1")} error={formState.errors.line1} />
      <TextField idPrefix="ad" label="Apartment, landmark" autoComplete="address-line2" optional reg={register("line2")} error={formState.errors.line2} />
      <TextField idPrefix="ad" label="City" autoComplete="address-level2" reg={register("city")} error={formState.errors.city} />
      <TextField idPrefix="ad" label="State" autoComplete="address-level1" optional reg={register("region")} error={formState.errors.region} />
      <TextField idPrefix="ad" label="PIN code" autoComplete="postal-code" inputMode="numeric" optional reg={register("postalCode")} error={formState.errors.postalCode} />
      <div className="row">
        <button className="btn" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? "Saving…" : "Save address"}
        </button>
        <button className="btn alt" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function Addresses() {
  const [list, setList] = useState<Address[] | null>(null);
  const [mode, setMode] = useState<"none" | "new" | string>("none");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState("");
  const addBtn = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    const r = await bff<Address[]>("/api/account/addresses");
    if (r.ok) setList(r.data);
    else setError(r.error.message);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function remove(id: string) {
    const r = await bff(`/api/account/addresses/${id}`, { method: "DELETE" });
    setConfirm(null);
    if (!r.ok) setError(r.error.message);
    await load();
    addBtn.current?.focus();
  }
  async function makeDefault(id: string) {
    const r = await bff(`/api/account/addresses/${id}`, { method: "PATCH", body: { isDefaultShipping: true } });
    if (!r.ok) setError(r.error.message);
    await load();
  }

  if (!list) return <div className="sk" aria-busy="true" aria-label="Loading addresses" style={{ height: 160, borderRadius: 12 }} />;
  return (
    <div>
      <h2 style={{ fontSize: "1.5rem", marginBottom: 12 }}>Saved addresses</h2>
      <FormMessage kind="err">{error}</FormMessage>
      {list.length === 0 && mode === "none" && <p className="mut">You have no saved addresses yet.</p>}
      <ul className="addrs">
        {list.map((a) =>
          mode === a.id ? (
            <li key={a.id}>
              <AddressForm
                initial={a}
                onCancel={() => setMode("none")}
                onSaved={async () => {
                  setMode("none");
                  await load();
                }}
              />
            </li>
          ) : (
            <li key={a.id} className="box">
              <p>
                <b>{a.name || "Address"}</b>
                {a.isDefaultShipping && <span className="pill">Default</span>}
              </p>
              <p className="mut">
                {[a.line1, a.line2, a.city, a.region, a.postalCode].filter(Boolean).join(", ")}
                {a.phone ? ` · ${a.phone}` : ""}
              </p>
              <div className="row" style={{ marginTop: 6 }}>
                <button type="button" className="lnk" onClick={() => setMode(a.id)}>
                  Edit<span className="sr-only"> address {a.line1}</span>
                </button>
                {!a.isDefaultShipping && (
                  <button type="button" className="lnk" onClick={() => makeDefault(a.id)}>
                    Make default<span className="sr-only"> address {a.line1}</span>
                  </button>
                )}
                {confirm === a.id ? (
                  <>
                    <button type="button" className="lnk danger" onClick={() => remove(a.id)}>
                      Confirm delete<span className="sr-only"> address {a.line1}</span>
                    </button>
                    <button type="button" className="lnk" onClick={() => setConfirm(null)}>
                      Keep
                    </button>
                  </>
                ) : (
                  <button type="button" className="lnk" onClick={() => setConfirm(a.id)}>
                    Delete<span className="sr-only"> address {a.line1}</span>
                  </button>
                )}
              </div>
            </li>
          ),
        )}
      </ul>
      {mode === "new" ? (
        <AddressForm
          onCancel={() => {
            setMode("none");
            addBtn.current?.focus();
          }}
          onSaved={async () => {
            setMode("none");
            await load();
          }}
        />
      ) : (
        <button ref={addBtn} type="button" className="btn alt" onClick={() => setMode("new")} style={{ marginTop: 12 }}>
          Add an address
        </button>
      )}
    </div>
  );
}
