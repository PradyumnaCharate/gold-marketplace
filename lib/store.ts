"use client";
import { create } from "zustand";
import type { Cart } from "./types";

interface State {
  cart: Cart | null;
  loaded: boolean;
  busy: boolean;
  toast: string | null;
  menuOpen: boolean;
  filtersOpen: boolean;
  refresh: (city?: string, methodId?: string) => Promise<void>;
  add: (variantId: string, quantity?: number) => Promise<boolean>;
  setQty: (variantId: string, quantity: number) => Promise<void>;
  remove: (variantId: string) => Promise<void>;
  showToast: (msg: string) => void;
  setMenu: (v: boolean) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

interface ApiErr {
  error?: { code?: string; message?: string; details?: { available?: number }[] };
}

function errMessage(j: ApiErr | null): string {
  const e = j?.error;
  if (!e) return "Something went wrong. Please try again.";
  if (e.code === "OUT_OF_STOCK") {
    const a = e.details?.[0]?.available;
    return typeof a === "number" ? `Only ${a} available in stock.` : "Not enough stock.";
  }
  return e.message || "Something went wrong. Please try again.";
}

export const useStore = create<State>((set, get) => {
  async function call(url: string, init?: RequestInit): Promise<{ ok: boolean; cart?: Cart; message?: string }> {
    set({ busy: true });
    try {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
      const j = await res.json().catch(() => null);
      if (!res.ok || j?.error) return { ok: false, message: errMessage(j) };
      set({ cart: j.data as Cart, loaded: true });
      return { ok: true, cart: j.data as Cart };
    } catch {
      return { ok: false, message: "Network problem. Please try again." };
    } finally {
      set({ busy: false });
    }
  }
  return {
    cart: null,
    loaded: false,
    busy: false,
    toast: null,
    menuOpen: false,
    filtersOpen: false,
    async refresh(city, methodId) {
      const q = new URLSearchParams();
      if (city) q.set("city", city);
      if (methodId) q.set("method", methodId);
      await call(q.size ? `/api/cart?${q}` : "/api/cart");
    },
    async add(variantId, quantity = 1) {
      const r = await call("/api/cart/items", { method: "POST", body: JSON.stringify({ variantId, quantity }) });
      get().showToast(r.ok ? "Added to cart · view cart from the bag icon" : r.message || "Could not add to cart");
      return r.ok;
    },
    async setQty(variantId, quantity) {
      const r = await call(`/api/cart/items/${encodeURIComponent(variantId)}`, { method: "PATCH", body: JSON.stringify({ quantity }) });
      if (!r.ok) get().showToast(r.message || "Could not update the cart");
    },
    async remove(variantId) {
      const r = await call(`/api/cart/items/${encodeURIComponent(variantId)}`, { method: "DELETE" });
      if (!r.ok) get().showToast(r.message || "Could not update the cart");
    },
    showToast(msg) {
      set({ toast: msg });
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => set({ toast: null }), 3200);
    },
    setMenu(v) {
      set({ menuOpen: v });
    },
  };
});
