"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ProductImage as Img } from "@/lib/types";
import { BLUR, RingIcon } from "./ProductImage";

export function Gallery({ images, title, badge }: { images: Img[]; title: string; badge?: string }) {
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [origin, setOrigin] = useState("50% 50%");
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const n = images.length;
  const alt = (k: number) => images[k].alt?.trim() || `${title}${n > 1 ? `, view ${k + 1} of ${n}` : ""}`;
  const go = (k: number) => {
    setI((k + n) % n);
    setZoom(false);
  };

  return (
    <div className="gal">
      <div
        className={`main ph${zoom ? " zoomed" : ""}`}
        role="group"
        aria-roledescription="carousel"
        aria-label={`${title} photos`}
        onPointerDown={(e) => {
          start.current = { x: e.clientX, y: e.clientY };
          moved.current = false;
        }}
        onPointerUp={(e) => {
          const s = start.current;
          start.current = null;
          if (!s || n < 2 || zoom) return;
          const dx = e.clientX - s.x;
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.clientY - s.y)) {
            moved.current = true;
            go(i + (dx < 0 ? 1 : -1));
          }
        }}
        onPointerMove={(e) => {
          if (!zoom) return;
          const r = e.currentTarget.getBoundingClientRect();
          setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`);
        }}
        onKeyDown={(e) => {
          if (n > 1 && e.key === "ArrowRight") go(i + 1);
          if (n > 1 && e.key === "ArrowLeft") go(i - 1);
        }}
      >
        {badge && <span className="badge">{badge}</span>}
        {n ? (
          <Image
            key={images[i].url}
            src={images[i].url}
            alt={alt(i)}
            fill
            priority
            sizes="(min-width:900px) 52vw, 100vw"
            placeholder="blur"
            blurDataURL={BLUR}
            style={{ transformOrigin: origin }}
          />
        ) : (
          <RingIcon />
        )}
        {n > 0 && (
          <button
            type="button"
            aria-label={zoom ? "Zoom out" : "Zoom in"}
            aria-pressed={zoom}
            style={{ position: "absolute", inset: 0, background: "transparent", border: 0, cursor: zoom ? "zoom-out" : "zoom-in" }}
            onClick={() => {
              if (moved.current) {
                moved.current = false;
                return;
              }
              setZoom((z) => !z);
            }}
          />
        )}
        {n > 1 && (
          <>
            <button type="button" className="nav prev" aria-label="Previous photo" onClick={() => go(i - 1)}>
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <button type="button" className="nav next" aria-label="Next photo" onClick={() => go(i + 1)}>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
      {n > 1 && (
        <div className="thumbs" role="group" aria-label="Choose photo">
          {images.slice(0, 8).map((im, k) => (
            <button key={im.url} type="button" className="th" aria-pressed={k === i} aria-label={`Show photo ${k + 1}`} onClick={() => go(k)}>
              <Image src={im.url} alt="" fill sizes="120px" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
