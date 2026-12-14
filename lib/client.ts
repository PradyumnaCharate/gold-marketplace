"use client";

import { authHeaders, clearAuthSession, saveAuthSession } from "./auth-storage";

export interface ApiFailure {
  code: string;
  message: string;
  status?: number;
  details?: unknown;
}
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiFailure };

/** One way to talk to our own route handlers: never throws, always the same shape. */
export async function bff<T = unknown>(url: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<ApiResult<T>> {
  try {
    const headers: Record<string, string> = { ...authHeaders(), ...(init.headers || {}) };
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(url, {
      method: init.method || "GET",
      headers: Object.keys(headers).length ? headers : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      credentials: "same-origin",
    });
    const j = await res.json().catch(() => null);
    if (j?.session?.accessToken && j?.session?.refreshToken) saveAuthSession(j.session);
    else if (j?.data?.session?.accessToken && j?.data?.session?.refreshToken) saveAuthSession(j.data.session);
    else if (j?.sessionCleared) clearAuthSession();
    if (j?.error) return { ok: false, error: { code: j.error.code || "ERROR", message: j.error.message || "Something went wrong. Please try again.", status: j.error.status ?? res.status, details: j.error.details } };
    if (!res.ok || !j) return { ok: false, error: { code: "ERROR", message: "Something went wrong. Please try again.", status: res.status } };
    return { ok: true, data: j.data as T };
  } catch {
    return { ok: false, error: { code: "NETWORK", message: "Network problem. Please check your connection and try again." } };
  }
}

/** Field-level messages from a backend validation error: { path: "shippingAddress.line1", message } */
export function fieldErrors(details: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (Array.isArray(details)) {
    for (const d of details) {
      if (d && typeof d.path === "string" && typeof d.message === "string") out[d.path.split(".").pop() as string] = d.message;
    }
  }
  return out;
}
