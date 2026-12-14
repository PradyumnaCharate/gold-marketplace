"use client";

const AUTH_KEY = "gf_auth";
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days (matches refresh token lifetime)

export interface StoredAuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

let memSession: StoredAuthSession | null = null;

export function saveAuthSession(tokens?: { accessToken?: string; refreshToken?: string } | null, ttlMs = SESSION_TTL_MS) {
  if (!tokens?.accessToken || !tokens?.refreshToken) return;
  const entry: StoredAuthSession = {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: Date.now() + ttlMs,
  };
  memSession = entry;
  try {
    window.localStorage.setItem(AUTH_KEY, JSON.stringify(entry));
  } catch {
    // private mode or quota exceeded — in-memory fallback holds the session
  }
}

export function getAuthSession(): { accessToken: string; refreshToken: string } | null {
  const now = Date.now();
  if (memSession && memSession.expiresAt > now) {
    return { accessToken: memSession.accessToken, refreshToken: memSession.refreshToken };
  }
  memSession = null;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthSession>;
    if (typeof parsed.accessToken === "string" && typeof parsed.refreshToken === "string" && typeof parsed.expiresAt === "number" && parsed.expiresAt > now) {
      memSession = { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken, expiresAt: parsed.expiresAt };
      return { accessToken: memSession.accessToken, refreshToken: memSession.refreshToken };
    }
    window.localStorage.removeItem(AUTH_KEY);
  } catch {
    // ignore storage errors
  }
  return null;
}

export function clearAuthSession() {
  memSession = null;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUTH_KEY);
  } catch {
    // ignore storage errors
  }
}

export function hasAuthSession(): boolean {
  return getAuthSession() !== null;
}

export function authHeaders(): Record<string, string> {
  const s = getAuthSession();
  if (!s) return {};
  return {
    Authorization: `Bearer ${s.accessToken}`,
    "X-Refresh-Token": s.refreshToken,
  };
}
