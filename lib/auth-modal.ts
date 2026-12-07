"use client";
import { create } from "zustand";
import type { Customer } from "./types";

export type AuthView = "login" | "register" | "verify" | "forgot" | "reset";
export interface AuthNotice {
  kind: "ok";
  text: string;
}
export interface OpenOptions {
  view?: AuthView;
  /** a same-site path to go to after sign-in (checked with safeNext) */
  next?: string | null;
  email?: string;
  /** runs after a successful sign-in (wishlist add, save preview, ...); the shopper stays on the page */
  onDone?: (customer: Customer | null) => void;
}

interface ModalState {
  open: boolean;
  view: AuthView;
  email: string;
  next: string | null;
  notice: AuthNotice | null;
  onDone: ((c: Customer | null) => void) | null;
  opener: HTMLElement | null;
  openAuth: (o?: OpenOptions) => void;
  setView: (view: AuthView, p?: { email?: string; notice?: AuthNotice | null }) => void;
  close: () => void;
}

/** The sign-in / sign-up modal: any entry point calls `openAuth`; `AuthModal` (mounted once in Providers) shows it. */
export const useAuthModal = create<ModalState>((set) => ({
  open: false,
  view: "login",
  email: "",
  next: null,
  notice: null,
  onDone: null,
  opener: null,
  openAuth(o = {}) {
    set({
      open: true,
      view: o.view || "login",
      email: o.email || "",
      next: o.next ?? null,
      notice: null,
      onDone: o.onDone ?? null,
      opener: typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null,
    });
  },
  setView(view, p = {}) {
    set((s) => ({ view, email: p.email ?? s.email, notice: p.notice ?? null }));
  },
  close() {
    set({ open: false, onDone: null });
  },
}));
