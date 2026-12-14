"use client";

const TOKENS_KEY = "gf_tryon_tokens";
const SESSION_KEY = "gf_tryon_session";
const PREFS_KEY = "gf_tryon_prefs";
const TOKEN_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const PREFS_TTL_MS = 365 * 24 * 60 * 60 * 1000; // 1 year
const MAX_TOKENS = 8;

type TokenEntry = { token: string; expiresAt: number };
type SessionEntry = { id: string; expiresAt: number };
type PrefsEntry = { consent: boolean; keep: boolean; expiresAt: number };

const memTokens = new Map<string, TokenEntry>();
let memSession: SessionEntry | null = null;
let memPrefs: PrefsEntry | null = null;

function readStorage<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // private mode or quota exceeded — in-memory fallback still holds the values
  }
}

function loadTokens(now = Date.now()): Record<string, TokenEntry> {
  const stored = readStorage<Record<string, TokenEntry>>(TOKENS_KEY);
  const out: Record<string, TokenEntry> = {};
  let dirty = false;

  if (stored && typeof stored === "object" && !Array.isArray(stored)) {
    for (const [id, entry] of Object.entries(stored)) {
      if (entry && typeof entry.token === "string" && typeof entry.expiresAt === "number" && entry.expiresAt > now) {
        out[id] = entry;
      } else {
        dirty = true;
      }
    }
  }
  for (const [id, entry] of memTokens.entries()) {
    if (entry.expiresAt > now) out[id] = entry;
    else memTokens.delete(id);
  }
  if (dirty) writeStorage(TOKENS_KEY, out);
  return out;
}

export function saveTryonToken(jobId: string, token?: string | null, ttlMs = TOKEN_TTL_MS) {
  if (!jobId || !token) return;
  const now = Date.now();
  const entry: TokenEntry = { token, expiresAt: now + ttlMs };
  memTokens.set(jobId, entry);
  const cur = loadTokens(now);
  delete cur[jobId];
  const entries = [...Object.entries(cur), [jobId, entry] as [string, TokenEntry]].slice(-MAX_TOKENS);
  writeStorage(TOKENS_KEY, Object.fromEntries(entries));
}

export function getTryonToken(jobId: string): string | undefined {
  if (!jobId) return undefined;
  return loadTokens()[jobId]?.token;
}

export function removeTryonToken(jobId: string) {
  if (!jobId) return;
  memTokens.delete(jobId);
  const cur = loadTokens();
  if (jobId in cur) {
    delete cur[jobId];
    writeStorage(TOKENS_KEY, cur);
  }
}

export function saveTryonSession(sessionId?: string | null, ttlMs = SESSION_TTL_MS) {
  if (!sessionId || !/^[a-f0-9]{32}$/.test(sessionId)) return;
  const entry: SessionEntry = { id: sessionId, expiresAt: Date.now() + ttlMs };
  memSession = entry;
  writeStorage(SESSION_KEY, entry);
}

export function getTryonSession(): string | undefined {
  const now = Date.now();
  if (memSession && memSession.expiresAt > now) return memSession.id;
  memSession = null;
  const stored = readStorage<SessionEntry>(SESSION_KEY);
  if (stored && typeof stored.id === "string" && typeof stored.expiresAt === "number" && stored.expiresAt > now) {
    memSession = stored;
    return stored.id;
  }
  try {
    if (stored) window.localStorage.removeItem(SESSION_KEY);
  } catch {}
  return undefined;
}

export function saveTryonPrefs(prefs: { consent: boolean; keep: boolean }, ttlMs = PREFS_TTL_MS) {
  const entry: PrefsEntry = { consent: !!prefs.consent, keep: !!prefs.keep, expiresAt: Date.now() + ttlMs };
  memPrefs = entry;
  writeStorage(PREFS_KEY, entry);
}

export function getTryonPrefs(): { consent: boolean; keep: boolean } | null {
  const now = Date.now();
  if (memPrefs && memPrefs.expiresAt > now) return { consent: memPrefs.consent, keep: memPrefs.keep };
  memPrefs = null;
  const stored = readStorage<PrefsEntry>(PREFS_KEY);
  if (stored && typeof stored.consent === "boolean" && typeof stored.keep === "boolean" && typeof stored.expiresAt === "number" && stored.expiresAt > now) {
    memPrefs = stored;
    return { consent: stored.consent, keep: stored.keep };
  }
  try {
    if (stored) window.localStorage.removeItem(PREFS_KEY);
  } catch {}
  return null;
}

export function tryonHeaders(jobId?: string): Record<string, string> {
  const h: Record<string, string> = {};
  const sessionId = getTryonSession();
  if (sessionId) h["X-Tryon-Session"] = sessionId;
  if (jobId) {
    const token = getTryonToken(jobId);
    if (token) h["X-Tryon-Token"] = token;
  }
  return h;
}
