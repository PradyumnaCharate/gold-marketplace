"use client";
import { create } from "zustand";

/** The try-at-home shortlist: pieces a shopper wants to try at home. Kept in this browser only (localStorage), at most MAX pieces. */
export const SHORTLIST_MAX = 5;
const KEY = "gf_hometry_shortlist";

export interface ShortItem {
  variantId: string;
  productId: string;
  slug: string;
  title: string;
  imageUrl: string | null;
}

interface State {
  items: ShortItem[];
  loaded: boolean;
  load: () => void;
  add: (item: ShortItem, max?: number) => "added" | "exists" | "full";
  remove: (variantId: string) => void;
  clear: () => void;
}

const valid = (x: unknown): x is ShortItem => {
  const i = x as ShortItem;
  return !!i && typeof i.variantId === "string" && /^[a-f\d]{24}$/i.test(i.variantId) && typeof i.slug === "string" && typeof i.title === "string";
};

export const parseShortlist = (raw: string | null, max = SHORTLIST_MAX): ShortItem[] => {
  try {
    const j = JSON.parse(raw || "[]");
    if (!Array.isArray(j)) return [];
    const seen = new Set<string>();
    return j.filter(valid).filter((i) => (seen.has(i.variantId) ? false : (seen.add(i.variantId), true))).slice(0, max).map((i) => ({ variantId: i.variantId, productId: String(i.productId || ""), slug: i.slug, title: i.title.slice(0, 200), imageUrl: typeof i.imageUrl === "string" ? i.imageUrl : null }));
  } catch {
    return [];
  }
};

const save = (items: ShortItem[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* private mode or blocked storage: the list lives for this page view only */
  }
};

export const useShortlist = create<State>((set, get) => ({
  items: [],
  loaded: false,
  load: () => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      /* no storage */
    }
    set({ items: parseShortlist(raw), loaded: true });
  },
  add: (item, max = SHORTLIST_MAX) => {
    const cur = get().items;
    if (cur.some((i) => i.variantId === item.variantId)) return "exists";
    if (cur.length >= Math.min(max, SHORTLIST_MAX)) return "full";
    const items = [...cur, item];
    set({ items });
    save(items);
    return "added";
  },
  remove: (variantId) => {
    const items = get().items.filter((i) => i.variantId !== variantId);
    set({ items });
    save(items);
  },
  clear: () => {
    set({ items: [] });
    save([]);
  },
}));

/** Other tabs: keep this one in step. */
export function watchShortlist() {
  const on = (e: StorageEvent) => {
    if (e.key === KEY) useShortlist.getState().load();
  };
  window.addEventListener("storage", on);
  useShortlist.getState().load();
  return () => window.removeEventListener("storage", on);
}
