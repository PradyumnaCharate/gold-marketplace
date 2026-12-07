"use client";
import { useRef } from "react";
import { ChevronLeft, ChevronRight, Minus, Plus, X } from "lucide-react";
import { useCast } from "@/lib/cast";

/** The phone as a remote while casting: swipe or tap to change the picture, zoom, stop. Always visible during a session. */
export function CastBar() {
  const { state, device, items, index, zoom, go, setZoom, stop } = useCast();
  const x0 = useRef<number | null>(null);
  if (state !== "casting") return null;
  const cur = items[index];
  return (
    <div className="castbar" role="region" aria-label="Casting controls">
      <div
        className="castpic"
        onPointerDown={(e) => (x0.current = e.clientX)}
        onPointerUp={(e) => {
          if (x0.current === null) return;
          const dx = e.clientX - x0.current;
          x0.current = null;
          if (Math.abs(dx) > 24) void go(dx < 0 ? 1 : -1);
        }}
        style={{ touchAction: "pan-y" }}
      >
        {cur && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cur.url} alt="" width={44} height={44} draggable={false} />
        )}
      </div>
      <div className="casttxt" role="status" aria-live="polite">
        <b>Casting to {device}</b>
        <small>
          {cur?.title} · {index + 1} of {items.length}
        </small>
      </div>
      <div className="castbtns">
        <button type="button" className="icon" aria-label="Previous picture" onClick={() => void go(-1)} disabled={items.length < 2}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <button type="button" className="icon" aria-label="Next picture" onClick={() => void go(1)} disabled={items.length < 2}>
          <ChevronRight aria-hidden="true" />
        </button>
        <button type="button" className="icon" aria-label="Zoom out" onClick={() => void setZoom(zoom - 0.5)} disabled={zoom <= 1}>
          <Minus aria-hidden="true" />
        </button>
        <button type="button" className="icon" aria-label="Zoom in" onClick={() => void setZoom(zoom + 0.5)} disabled={zoom >= 3}>
          <Plus aria-hidden="true" />
        </button>
        <button type="button" className="btn" onClick={stop}>
          <X size={16} aria-hidden="true" style={{ marginRight: 4, verticalAlign: "-3px" }} />
          Stop
        </button>
      </div>
    </div>
  );
}
