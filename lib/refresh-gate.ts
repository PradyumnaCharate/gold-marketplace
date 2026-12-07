/**
 * Refresh tokens rotate and are single use. Several requests in the same instant (page + data calls) all carry the same
 * old refresh cookie, so the first one performs the refresh and the others share its outcome: in-flight sharing, plus a short
 * grace window for requests that were sent before the browser stored the rotated cookies. Failure (null) is shared while in flight only.
 */
export function createRefreshGate<T>(doRefresh: (refreshToken: string) => Promise<T | null>, opts: { graceMs?: number; now?: () => number } = {}) {
  const graceMs = opts.graceMs ?? 15_000;
  const now = opts.now ?? Date.now;
  const inflight = new Map<string, Promise<T | null>>();
  const recent = new Map<string, { value: T; at: number }>();

  /** Forget the grace cache (logout): a revoked family must not be handed cached tokens. */
  function reset() {
    recent.clear();
  }

  async function refresh(refreshToken: string): Promise<T | null> {
    const t = now();
    for (const [k, v] of recent) if (t - v.at > graceMs) recent.delete(k);
    const hit = recent.get(refreshToken);
    if (hit) return hit.value;
    const running = inflight.get(refreshToken);
    if (running) return running;
    const p = (async () => {
      try {
        const v = await doRefresh(refreshToken);
        if (v) recent.set(refreshToken, { value: v, at: now() });
        return v;
      } finally {
        inflight.delete(refreshToken);
      }
    })();
    inflight.set(refreshToken, p);
    return p;
  }
  return Object.assign(refresh, { reset });
}
