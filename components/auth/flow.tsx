"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { useAuth } from "@/lib/auth-store";
import type { AuthView } from "@/lib/auth-modal";
import { safeNext } from "@/lib/security";
import { useStore } from "@/lib/store";
import type { Customer } from "@/lib/types";

export interface GoParams {
  email?: string;
  /** "reset" = password just changed, "registered" = email just verified */
  notice?: "reset" | "registered";
}

/** What the auth forms need from their surroundings: the same forms run on a page (navigate) and in the modal (switch view). */
export interface Flow {
  modal: boolean;
  next: string | null;
  go: (view: AuthView, p?: GoParams) => void;
  /** a link (page) or a button (modal) to another auth view */
  link: (view: AuthView, content: ReactNode, p?: GoParams, className?: string) => ReactNode;
  /** after any successful sign-in: remember the customer, reload the claimed cart, continue where the shopper was */
  done: (customer: Customer | null) => Promise<void>;
  Title: (props: { children: ReactNode }) => ReactNode;
}

const Ctx = createContext<Flow | null>(null);
export const FlowProvider = Ctx.Provider;

const PATH: Record<AuthView, string> = { login: "/login", register: "/register", verify: "/verify-email", forgot: "/forgot-password", reset: "/reset-password" };

export function authHref(view: AuthView, next: string | null, p: GoParams = {}): string {
  const q = new URLSearchParams();
  if (p.email && (view === "verify" || view === "reset")) q.set("email", p.email);
  if (next && (view === "login" || view === "register" || view === "verify")) q.set("next", next);
  if (view === "login" && p.notice === "reset") q.set("reset", "1");
  if (view === "login" && p.notice === "registered") q.set("registered", "1");
  const s = q.toString();
  return PATH[view] + (s ? `?${s}` : "");
}

function usePageFlow(next: string | null): Flow {
  const router = useRouter();
  const setCustomer = useAuth((s) => s.setCustomer);
  const refresh = useStore((s) => s.refresh);
  const go = useCallback((view: AuthView, p?: GoParams) => router.push(authHref(view, next, p)), [router, next]);
  const done = useCallback(
    async (customer: Customer | null) => {
      setCustomer(customer);
      await refresh();
      router.replace(safeNext(next));
      router.refresh();
    },
    [next, refresh, router, setCustomer],
  );
  return useMemo(
    () => ({
      modal: false,
      next,
      go,
      done,
      link: (view, content, p, className) => (
        <Link href={authHref(view, next, p)} className={className}>
          {content}
        </Link>
      ),
      Title: ({ children }) => <h1>{children}</h1>,
    }),
    [next, go, done],
  );
}

/** Inside the modal: the modal's flow; on a page: navigation. */
export function useFlow(next: string | null): Flow {
  const page = usePageFlow(next);
  return useContext(Ctx) ?? page;
}
