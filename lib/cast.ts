"use client";
import { create } from "zustand";

/** The Cast sender: loads Google's sender script only when the shopper taps a Cast button, never connects by itself. */
export const NAMESPACE = "urn:x-cast:com.aurum.gallery";
const SCRIPT = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
const DEFAULT_RECEIVER = "CC1AD845"; // Google's default media receiver: shows images, no registration needed

export interface CastItem {
  url: string;
  title: string;
  caption: string;
}
export type CastMessage = { type: "show"; imageUrl: string; title: string; caption: string; items?: { url: string; title: string; caption: string }[]; index?: number } | { type: "next" } | { type: "prev" } | { type: "zoom"; level: number } | { type: "clear" };

/* The slice of the Cast framework we use. */
interface CastSession {
  sendMessage: (ns: string, msg: unknown) => Promise<unknown>;
  getCastDevice: () => { friendlyName: string };
  getSessionObj: () => { loadMedia: (r: unknown) => Promise<unknown> };
  endSession: (stopCasting: boolean) => void;
}
interface CastContext {
  setOptions: (o: Record<string, unknown>) => void;
  requestSession: () => Promise<unknown>;
  getCurrentSession: () => CastSession | null;
  addEventListener: (type: string, fn: (e: { sessionState?: string }) => void) => void;
  endCurrentSession: (stop: boolean) => void;
}
interface CastApi {
  framework: { CastContext: { getInstance: () => CastContext }; CastContextEventType: { SESSION_STATE_CHANGED: string }; SessionState: { SESSION_ENDED: string } };
}
interface ChromeCast {
  AutoJoinPolicy: { PAGE_SCOPED: string };
  media: { DEFAULT_MEDIA_RECEIVER_APP_ID: string; MediaInfo: new (url: string, type: string) => { metadata?: unknown }; LoadRequest: new (info: unknown) => unknown; GenericMediaMetadata: new () => { title?: string; subtitle?: string } };
}
const g = () => window as unknown as { cast?: CastApi; chrome?: { cast?: ChromeCast }; __onGCastApiAvailable?: (ok: boolean) => void };

/** Cast works in Chrome-family browsers on desktop and Android. iPhones, iPads and Safari do not have it. */
export function castSupported(): boolean {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent;
  if (g().cast?.framework) return true; // already loaded (or a test double)
  return !!(window as unknown as { chrome?: unknown }).chrome && /Chrome|Chromium|CriOS|Edg\//.test(ua) && !/iPhone|iPad|iPod|CriOS/.test(ua);
}

let ready: Promise<boolean> | null = null;
function loadFramework(appId: string): Promise<boolean> {
  ready ||= new Promise<boolean>((resolve) => {
    const init = () => {
      const w = g();
      if (!w.cast?.framework || !w.chrome?.cast) return resolve(false);
      const ctx = w.cast.framework.CastContext.getInstance();
      ctx.setOptions({ receiverApplicationId: appId || w.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID || DEFAULT_RECEIVER, autoJoinPolicy: w.chrome.cast.AutoJoinPolicy.PAGE_SCOPED });
      ctx.addEventListener(w.cast.framework.CastContextEventType.SESSION_STATE_CHANGED, (e) => {
        if (e.sessionState === w.cast!.framework.SessionState.SESSION_ENDED) useCast.setState({ state: "idle", device: "", items: [], index: 0 });
      });
      resolve(true);
    };
    if (g().cast?.framework) return init();
    g().__onGCastApiAvailable = (ok) => (ok ? init() : resolve(false));
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
  return ready.then((ok) => {
    if (!ok) ready = null; // allow another try later
    return ok;
  });
}

interface State {
  state: "idle" | "connecting" | "casting";
  device: string;
  items: CastItem[];
  index: number;
  zoom: number;
  /** a short message for the shopper when something failed */
  error: string;
  start: (items: CastItem[], appId: string) => Promise<void>;
  go: (delta: 1 | -1) => Promise<void>;
  setZoom: (level: number) => Promise<void>;
  stop: () => void;
}

const session = (): CastSession | null => g().cast?.framework.CastContext.getInstance().getCurrentSession() ?? null;
const custom = (appId: string) => !!appId;

async function showItem(item: CastItem, appId: string, total: number, index: number) {
  const s = session();
  if (!s) return;
  if (custom(appId)) {
    // the list rides along (additive fields) so the TV can move on by itself when it gets next / prev
    await s.sendMessage(NAMESPACE, { type: "show", imageUrl: item.url, title: item.title, caption: item.caption || `Image ${index + 1} of ${total}`, items: useCast.getState().items, index } satisfies CastMessage);
    return;
  }
  const cc = g().chrome!.cast!;
  const info = new cc.media.MediaInfo(item.url, "image/jpeg");
  const meta = new cc.media.GenericMediaMetadata();
  meta.title = item.title;
  meta.subtitle = item.caption;
  info.metadata = meta;
  await s.getSessionObj().loadMedia(new cc.media.LoadRequest(info));
}

let currentApp = "";
export const useCast = create<State>((set, get) => ({
  state: "idle",
  device: "",
  items: [],
  index: 0,
  zoom: 1,
  error: "",
  start: async (items, appId) => {
    currentApp = appId;
    set({ state: "connecting", error: "" });
    const ok = await loadFramework(appId);
    if (!ok) return set({ state: "idle", error: "Casting is not available in this browser." });
    try {
      await g().cast!.framework.CastContext.getInstance().requestSession(); // opens the browser's own device picker
    } catch (e) {
      const code = typeof e === "string" ? e : (e as { code?: string })?.code;
      return set({ state: "idle", error: code === "cancel" ? "" : "Could not connect to a TV. Check that it is on the same Wi-Fi and try again." });
    }
    const s = session();
    if (!s) return set({ state: "idle", error: "Could not connect to a TV. Please try again." });
    set({ state: "casting", device: s.getCastDevice().friendlyName, items, index: 0, zoom: 1 });
    try {
      await showItem(items[0], appId, items.length, 0);
    } catch {
      set({ error: "The TV did not accept the picture. Please try again." });
    }
  },
  go: async (delta) => {
    const { items, index } = get();
    if (!items.length) return;
    const next = (index + delta + items.length) % items.length;
    set({ index: next, zoom: 1 });
    try {
      if (custom(currentApp)) await session()?.sendMessage(NAMESPACE, { type: delta > 0 ? "next" : "prev" } satisfies CastMessage);
      else await showItem(items[next], currentApp, items.length, next);
    } catch {
      set({ error: "The TV did not respond." });
    }
  },
  setZoom: async (level) => {
    const z = Math.min(3, Math.max(1, level));
    set({ zoom: z });
    if (custom(currentApp)) await session()?.sendMessage(NAMESPACE, { type: "zoom", level: z } satisfies CastMessage).catch(() => undefined);
  },
  stop: () => {
    const s = session();
    if (s && custom(currentApp)) void s.sendMessage(NAMESPACE, { type: "clear" } satisfies CastMessage).catch(() => undefined);
    try {
      g().cast?.framework.CastContext.getInstance().endCurrentSession(true);
    } catch {
      /* already gone */
    }
    set({ state: "idle", device: "", items: [], index: 0, zoom: 1 });
  },
}));
