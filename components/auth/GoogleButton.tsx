"use client";
import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(o: { client_id: string; callback: (r: { credential?: string }) => void }): void;
          renderButton(el: HTMLElement, o: Record<string, unknown>): void;
        };
      };
    };
  }
}

const SRC = "https://accounts.google.com/gsi/client";
const UNAVAILABLE = "Google sign-in is not available right now. Please use your email.";
const LOADING = "Google sign-in is still loading. Please try again in a moment.";

// Google Identity Services is initialised once per client id; the callback always reaches the latest mounted button.
let latest: ((idToken: string) => void) | null = null;
let initialisedFor = "";

function GLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z" />
      <path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-7.9-6.2a24 24 0 0 0 0 21.6l7.9-6.2z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

/**
 * "Continue with Google". With a client id it is Google's own button (Google Identity Services, loaded on demand); the ID token goes to our
 * route handler, which sends it to the backend. Without a client id (the shop has Google sign-in switched on but none is set yet) the same-looking
 * button answers a click with a friendly message, and starts working with no code change once the client id is saved.
 */
export function GoogleButton({ clientId, onToken }: { clientId: string | null; onToken: (idToken: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "ready" | "failed">("idle");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    latest = onToken;
    return () => {
      if (latest === onToken) latest = null;
    };
  }, [onToken]);

  useEffect(() => {
    if (!clientId) return;
    let dead = false;
    const start = () => {
      if (dead || !window.google || !box.current) return;
      try {
        if (initialisedFor !== clientId) {
          window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => r.credential && latest?.(r.credential) });
          initialisedFor = clientId;
        }
        const w = Math.round(Math.min(400, Math.max(200, box.current.parentElement?.clientWidth || 320)));
        box.current.replaceChildren(); // a second start (strict mode, late script load) must not stack buttons
        window.google.accounts.id.renderButton(box.current, { theme: "outline", size: "large", text: "continue_with", shape: "rectangular", width: w });
        setState("ready");
      } catch {
        setState("failed");
      }
    };
    if (window.google) start();
    else {
      let s = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
      if (!s) {
        s = document.createElement("script");
        s.src = SRC;
        s.async = true;
        document.head.appendChild(s);
      }
      s.addEventListener("load", start);
      s.addEventListener("error", () => !dead && setState("failed"));
    }
    return () => {
      dead = true;
    };
  }, [clientId]);

  const real = !!clientId && state !== "failed";
  return (
    <div className="gwrap">
      {real && <div ref={box} className="gbtn" hidden={state !== "ready"} aria-label="Continue with Google" />}
      {!(real && state === "ready") && (
        <button type="button" className="gfake" onClick={() => setMsg(clientId && state === "idle" ? LOADING : UNAVAILABLE)}>
          <GLogo />
          <span>Continue with Google</span>
        </button>
      )}
      <div role="status" aria-live="polite">
        {msg ? <p className="msg err">{msg}</p> : null}
      </div>
    </div>
  );
}
