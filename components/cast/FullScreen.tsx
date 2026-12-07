"use client";
import { useEffect, useRef, useState } from "react";

export interface Shot {
  url: string;
  alt: string;
}

/** The fallback where Cast does not exist: the pictures full screen, easy to hold up or mirror to a TV. */
export function FullScreen({ shots, open, onClose }: { shots: Shot[]; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(0);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setI(0);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);
  const go = (n: number) => setI((x) => (x + n + shots.length) % shots.length);
  return (
    <dialog
      ref={ref}
      className="fsview"
      aria-label="Full screen pictures"
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(1);
        if (e.key === "ArrowLeft") go(-1);
      }}
    >
      {open && shots[i] && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={shots[i].url} alt={shots[i].alt} />
      )}
      <div className="fsbar">
        {shots.length > 1 && (
          <button type="button" className="btn alt" onClick={() => go(-1)}>
            Previous
          </button>
        )}
        <span aria-live="polite">
          {i + 1} of {shots.length}
        </span>
        {shots.length > 1 && (
          <button type="button" className="btn alt" onClick={() => go(1)}>
            Next
          </button>
        )}
        <button type="button" className="btn" onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>
  );
}
