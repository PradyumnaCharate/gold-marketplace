"use client";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { X } from "lucide-react";
import { useAuth } from "@/lib/auth-store";
import { useAuthModal, type AuthView } from "@/lib/auth-modal";
import { safeNext } from "@/lib/security";
import { useStore } from "@/lib/store";
import type { Customer } from "@/lib/types";
import { ForgotForm } from "./ForgotForm";
import { FlowProvider, type Flow, type GoParams } from "./flow";
import { LoginForm } from "./LoginForm";
import { RegisterForm } from "./RegisterForm";
import { ResetForm } from "./ResetForm";
import { VerifyForm } from "./VerifyForm";

const NOTICE = { reset: "Password updated. Log in with your new password.", registered: "Your email is verified. Log in to continue." } as const;

/**
 * Sign in / sign up as a dialog over the current page (native <dialog>: focus is trapped, Esc closes, focus returns to the opener).
 * Same BFF endpoints as the /login, /register ... pages; those pages stay for direct links and SEO. Phones get a bottom sheet.
 */
export function AuthModal() {
  const s = useAuthModal();
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const path = usePathname();
  const setCustomer = useAuth((a) => a.setCustomer);
  const refresh = useStore((a) => a.refresh);

  // show / hide the native dialog
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (s.open && !d.open) {
      d.showModal();
      document.documentElement.classList.add("modal-open");
    }
    if (!s.open && d.open) d.close();
    if (!s.open) document.documentElement.classList.remove("modal-open");
  }, [s.open]);
  useEffect(() => () => document.documentElement.classList.remove("modal-open"), []);

  // focus the first field of each view (the dialog would otherwise focus the close button)
  useEffect(() => {
    if (!s.open) return;
    const t = setTimeout(() => {
      const d = ref.current;
      const inputs = [...(d?.querySelectorAll<HTMLInputElement>("input:not([type=hidden])") ?? [])];
      // the verify view arrives with the email filled in: start at the empty code field
      (inputs.find((i) => !i.value) || inputs[0])?.focus();
    }, 30);
    return () => clearTimeout(t);
  }, [s.open, s.view]);

  const done = useCallback(
    async (customer: Customer | null) => {
      const { onDone, next } = useAuthModal.getState();
      setCustomer(customer);
      await refresh();
      useAuthModal.getState().close();
      onDone?.(customer);
      const target = next ? safeNext(next) : null;
      if (target && target !== path) router.push(target);
      router.refresh();
      // native close() restores focus when the opener is still on the page; this covers openers that were replaced by the new state
      const opener = useAuthModal.getState().opener;
      setTimeout(() => {
        if (opener?.isConnected && document.activeElement === document.body) opener.focus();
      }, 50);
    },
    [path, refresh, router, setCustomer],
  );

  const flow: Flow = useMemo(
    () => ({
      modal: true,
      next: s.next,
      done,
      go: (view: AuthView, p?: GoParams) => s.setView(view, { email: p?.email, notice: p?.notice ? { kind: "ok", text: NOTICE[p.notice] } : null }),
      link: (view, content, p, className) => (
        <button type="button" className={className || "lnk"} onClick={() => useAuthModal.getState().setView(view, { email: p?.email, notice: p?.notice ? { kind: "ok", text: NOTICE[p.notice] } : null })}>
          {content}
        </button>
      ),
      Title: ({ children }) => <h2 id="auth-h">{children}</h2>,
    }),
    [done, s],
  );

  const tab = s.view === "login" || s.view === "register" ? s.view : null;
  const key = `${s.view}:${s.email}`;
  return (
    <dialog
      ref={ref}
      className="authm"
      aria-labelledby="auth-h"
      onClose={() => s.open && useAuthModal.getState().close()}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close(); // a click on the backdrop
      }}
      onKeyDown={(e) => {
        // keep Tab inside the dialog (the page behind is inert already; this stops focus from leaving for the browser UI)
        if (e.key !== "Tab") return;
        const els = [...(ref.current?.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([type=hidden]):not([disabled]), a[href], [tabindex]:not([tabindex='-1'])") ?? [])].filter((x) => x.offsetParent !== null && x.tabIndex >= 0);
        if (!els.length) return;
        const first = els[0], last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }}
    >
      <div className="authm-in">
        <span className="authm-grip" aria-hidden="true" />
        <button type="button" className="icon authm-x" aria-label="Close" onClick={() => ref.current?.close()}>
          <X aria-hidden="true" />
        </button>
        {tab && (
          <div className="authm-tabs" role="tablist" aria-label="Sign in or create an account">
            {(["login", "register"] as const).map((v) => (
              <button key={v} type="button" role="tab" id={`authtab-${v}`} aria-selected={tab === v} aria-controls="auth-panel" tabIndex={tab === v ? 0 : -1} onClick={() => s.setView(v)}
                onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); s.setView(v === "login" ? "register" : "login"); setTimeout(() => document.getElementById(`authtab-${v === "login" ? "register" : "login"}`)?.focus(), 0); } }}>
                {v === "login" ? "Log in" : "Create account"}
              </button>
            ))}
          </div>
        )}
        <div id="auth-panel" role={tab ? "tabpanel" : undefined} aria-labelledby={tab ? `authtab-${tab}` : undefined}>
          {s.open && (
            <FlowProvider value={flow}>
              {s.notice && s.view !== "login" && <p className="msg ok" role="status">{s.notice.text}</p>}
              {s.view === "login" && <LoginForm key={key} next={s.next} reset={s.notice?.text === NOTICE.reset} registered={s.notice?.text === NOTICE.registered} />}
              {s.view === "register" && <RegisterForm key={key} next={s.next} />}
              {s.view === "verify" && <VerifyForm key={key} email={s.email || null} next={s.next} />}
              {s.view === "forgot" && <ForgotForm key={key} />}
              {s.view === "reset" && <ResetForm key={key} email={s.email || null} />}
            </FlowProvider>
          )}
        </div>
      </div>
    </dialog>
  );
}
