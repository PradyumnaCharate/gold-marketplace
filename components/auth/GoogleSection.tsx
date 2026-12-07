"use client";
import { useCallback, useState } from "react";
import { bff } from "@/lib/client";
import { useFlags } from "@/lib/flags";
import type { Customer } from "@/lib/types";
import { GoogleButton } from "./GoogleButton";
import type { Flow } from "./flow";

/** "or" + Google, shown whenever the shop has Google sign-in switched on (login and sign-up views, page and modal alike). */
export function GoogleSection({ flow }: { flow: Flow }) {
  const flags = useFlags();
  const [error, setError] = useState("");
  const { done } = flow;
  const onToken = useCallback(
    async (idToken: string) => {
      setError("");
      const r = await bff<{ customer: Customer | null }>("/api/auth/google", { method: "POST", body: { idToken } });
      if (r.ok) await done(r.data.customer);
      else setError(r.error.message);
    },
    [done],
  );
  if (!flags.googleLogin) return null;
  return (
    <div className="alt-login">
      <p className="or" aria-hidden="true">
        <span>or</span>
      </p>
      <GoogleButton clientId={flags.googleClientId || null} onToken={onToken} />
      <div role="alert">{error ? <p className="msg err">{error}</p> : null}</div>
    </div>
  );
}
