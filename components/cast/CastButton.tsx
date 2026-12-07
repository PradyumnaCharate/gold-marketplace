"use client";
import { useEffect, useState } from "react";
import { Cast, Maximize2 } from "lucide-react";
import { bff } from "@/lib/client";
import { castSupported, useCast, type CastItem } from "@/lib/cast";
import { useFlags } from "@/lib/flags";
import { useStore } from "@/lib/store";
import { FullScreen, type Shot } from "./FullScreen";

export type CastSource = { type: "product"; slug: string } | { type: "preview"; savedId: string };

/**
 * "Cast to TV" where the browser can cast (Chrome on desktop and Android), a full-screen viewer everywhere else.
 * Tapping it opens the browser's own device picker: nothing connects by itself, and the TV only gets short-lived image urls.
 */
export function CastButton({ source, shots, className = "btn alt", label = "Cast to TV" }: { source: CastSource; shots: Shot[]; className?: string; label?: string }) {
  const { castAppId } = useFlags();
  const toast = useStore((s) => s.showToast);
  const state = useCast((s) => s.state);
  const start = useCast((s) => s.start);
  const [supported, setSupported] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => setSupported(castSupported()), []);
  if (supported === null) return <span className={className} aria-hidden="true" style={{ visibility: "hidden" }}>{label}</span>; // keeps the row's height: no layout shift

  if (!supported) {
    return (
      <>
        <button type="button" className={className} onClick={() => setFull(true)} disabled={!shots.length}>
          <Maximize2 size={16} aria-hidden="true" style={{ marginRight: 6, verticalAlign: "-3px" }} />
          Full screen
        </button>
        <FullScreen shots={shots} open={full} onClose={() => setFull(false)} />
      </>
    );
  }
  const run = async () => {
    setBusy(true);
    const r = await bff<{ items: CastItem[] }>("/api/cast/sign", { method: "POST", body: source });
    if (!r.ok) {
      setBusy(false);
      return toast(r.error.code === "UNAUTHENTICATED" ? "Please log in to cast your saved previews." : "We could not prepare the pictures for the TV. Please try again.");
    }
    await start(r.data.items, castAppId);
    setBusy(false);
    const err = useCast.getState().error;
    if (err) toast(err);
  };
  return (
    <button type="button" className={className} onClick={run} disabled={busy || state === "connecting"} aria-busy={busy}>
      <Cast size={16} aria-hidden="true" style={{ marginRight: 6, verticalAlign: "-3px" }} />
      {state === "casting" ? "Cast again" : label}
    </button>
  );
}
