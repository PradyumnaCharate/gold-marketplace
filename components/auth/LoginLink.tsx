"use client";
import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { useAuthModal, type AuthView, type OpenOptions } from "@/lib/auth-modal";
import { useFlags } from "@/lib/flags";
import { authHref } from "./flow";

/**
 * Every "log in" / "create an account" entry point. A real link to /login (or /register): without JavaScript, with a modifier key
 * (open in new tab) or when accounts are off it navigates; otherwise it opens the sign-in modal over the current page.
 */
export function LoginLink({ view = "login", next, onDone, className, children, onOpen, ...rest }: { view?: AuthView; next?: string | null; onDone?: OpenOptions["onDone"]; className?: string; children: ReactNode; onOpen?: () => void; "aria-label"?: string; prefetch?: boolean }) {
  const flags = useFlags();
  const open = useAuthModal((s) => s.openAuth);
  return (
    <Link
      {...rest}
      href={authHref(view, next ?? null)}
      className={className}
      prefetch={false}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        if (!flags.accounts || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onOpen?.();
        open({ view, next: next ?? null, onDone });
      }}
    >
      {children}
    </Link>
  );
}
