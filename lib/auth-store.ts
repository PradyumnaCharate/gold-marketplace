"use client";
import { create } from "zustand";
import { bff } from "./client";
import { clearAuthSession, hasAuthSession } from "./auth-storage";
import type { Customer, WishlistItem } from "./types";
import { useStore } from "./store";

interface WishlistPayload {
  count: number;
  items: WishlistItem[];
}

interface AuthState {
  customer: Customer | null;
  loaded: boolean;
  /** productId -> variant ids that are in the customer's wishlist */
  wish: Record<string, string[]>;
  wishLoaded: boolean;
  init: () => Promise<void>;
  setCustomer: (c: Customer | null) => void;
  logout: () => Promise<boolean>;
  loadWishlist: () => Promise<WishlistItem[]>;
  toggleWish: (p: { productId: string; slug?: string; variantId?: string }) => Promise<"login" | "added" | "removed" | "error">;
}

const hasFlag = () => typeof document !== "undefined" && /(?:^|;\s*)gf_in=1/.test(document.cookie);

const index = (items: WishlistItem[]) => {
  const m: Record<string, string[]> = {};
  for (const i of items) (m[i.productId] ||= []).push(i.variantId);
  return m;
};

let initStarted = false;

export const useAuth = create<AuthState>((set, get) => ({
  customer: null,
  loaded: false,
  wish: {},
  wishLoaded: false,
  async init() {
    if (initStarted) return;
    initStarted = true;
    if (!hasFlag() && !hasAuthSession()) {
      set({ loaded: true });
      return;
    }
    const r = await bff<{ customer: Customer | null }>("/api/auth/session");
    set({ customer: r.ok ? r.data.customer : null, loaded: true });
  },
  setCustomer(c) {
    set({ customer: c, loaded: true, ...(c ? {} : { wish: {}, wishLoaded: false }) });
  },
  async logout() {
    const r = await bff("/api/auth/logout", { method: "POST" });
    clearAuthSession();
    set({ customer: null, wish: {}, wishLoaded: false });
    void useStore.getState().refresh();
    return r.ok;
  },
  async loadWishlist() {
    const r = await bff<WishlistPayload>("/api/wishlist");
    if (!r.ok) return [];
    set({ wish: index(r.data.items), wishLoaded: true });
    return r.data.items;
  },
  async toggleWish({ productId, slug, variantId }) {
    const { customer, wish } = get();
    if (!customer) return "login";
    const have = wish[productId];
    const toast = useStore.getState().showToast;
    if (have?.length) {
      for (const v of have) {
        const r = await bff<WishlistPayload>(`/api/wishlist/items/${v}`, { method: "DELETE" });
        if (!r.ok) {
          toast(r.error.message);
          return "error";
        }
        set({ wish: index(r.data.items), wishLoaded: true });
      }
      toast("Removed from your wishlist");
      return "removed";
    }
    const r = await bff<WishlistPayload>("/api/wishlist/items", { method: "POST", body: variantId ? { variantId } : { slug } });
    if (!r.ok) {
      toast(r.error.message);
      return "error";
    }
    set({ wish: index(r.data.items), wishLoaded: true });
    toast("Saved to your wishlist");
    return "added";
  },
}));
